-- ==============================================================================
-- Migration: 20261219000002_advance_order_booking_stock_on_delivery.sql
-- Description:
--   1. Allow creating/booking orders for any date without requiring current
--      warehouse stock (no stock check or reservation during order creation).
--   2. Enforce warehouse stock availability check at delivery execution time
--      in rpc_execute_delivery_stop.
--   3. Make rpc_cancel_customer_order safely handle unreserved orders.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.rpc_create_customer_order(
    p_customer_id UUID,
    p_delivery_address TEXT,
    p_delivery_date DATE,
    p_assigned_staff_id UUID DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_items JSONB DEFAULT '[]'::jsonb,
    p_idempotency_key VARCHAR DEFAULT NULL,
    p_price_override_reason TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role VARCHAR;
    v_perms JSONB;
    v_customer RECORD;
    v_default_wh_id UUID;
    v_wh_location_id UUID;
    v_order_id UUID;
    v_order_num VARCHAR(50);
    v_invoice_id UUID;
    v_invoice_num VARCHAR(50);
    v_subtotal NUMERIC(12,2) := 0.00;
    v_tax_total NUMERIC(12,2) := 0.00;
    v_total_amount NUMERIC(12,2) := 0.00;
    v_item RECORD;
    v_product RECORD;
    v_special_price NUMERIC(12,2);
    v_base_unit_price NUMERIC(12,2);
    v_final_unit_price NUMERIC(12,2);
    v_is_overridden BOOLEAN;
    v_effective_gst_rate NUMERIC(5,2) := 0.00;
    v_item_subtotal NUMERIC(12,2);
    v_item_tax NUMERIC(12,2) := 0.00;
    v_item_total NUMERIC(12,2);
    v_existing_order_id UUID;
    v_existing_order_num VARCHAR(50);
    v_existing_total NUMERIC(12,2);
    v_target_date DATE;
    v_req_item RECORD;
BEGIN
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Access denied: unauthenticated caller.';
    END IF;

    IF NOT public.is_active_user() THEN
        RAISE EXCEPTION 'Access denied: caller does not have an active profile.';
    END IF;

    v_caller_role := public.get_user_role();
    v_perms := public.get_staff_permissions();

    IF v_caller_role != 'owner' AND (v_perms->>'can_manage_orders')::boolean != true THEN
        RAISE EXCEPTION 'Access denied: caller does not have order creation authority.';
    END IF;

    IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
        PERFORM pg_advisory_xact_lock(hashtext('order_idemp_' || trim(p_idempotency_key)));

        SELECT id, order_number, total_amount INTO v_existing_order_id, v_existing_order_num, v_existing_total
        FROM public.orders
        WHERE idempotency_key = trim(p_idempotency_key);

        IF FOUND THEN
            SELECT id, invoice_number INTO v_invoice_id, v_invoice_num
            FROM public.invoices
            WHERE order_id = v_existing_order_id
            LIMIT 1;

            RETURN pg_catalog.jsonb_build_object(
                'success', true,
                'idempotent', true,
                'order_id', v_existing_order_id,
                'order_number', v_existing_order_num,
                'invoice_id', v_invoice_id,
                'invoice_number', v_invoice_num,
                'total_amount', v_existing_total
            );
        END IF;
    END IF;

    IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'Order items array cannot be empty.';
    END IF;

    SELECT id, location_id INTO v_default_wh_id, v_wh_location_id
    FROM public.warehouses
    WHERE is_default = true
    LIMIT 1;

    IF v_default_wh_id IS NULL OR v_wh_location_id IS NULL THEN
        RAISE EXCEPTION 'Canonical warehouse configuration is missing.';
    END IF;

    v_target_date := COALESCE(p_delivery_date, CURRENT_DATE);

    SELECT * INTO v_customer FROM public.customers WHERE id = p_customer_id AND is_active = true FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Customer not found or inactive.';
    END IF;

    -- 1. Validate item quantities are positive (no stock check or reservation on booking)
    FOR v_req_item IN
        SELECT (x.product_id)::UUID as product_id, SUM(x.quantity)::INT as total_req_qty
        FROM jsonb_to_recordset(p_items) AS x(product_id UUID, quantity INT)
        GROUP BY x.product_id
    LOOP
        IF v_req_item.total_req_qty <= 0 THEN
            RAISE EXCEPTION 'Quantity for product % must be greater than zero.', v_req_item.product_id;
        END IF;
    END LOOP;

    -- 2. Calculate order totals using authoritative pricing (0% GST)
    FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(
        product_id UUID,
        quantity INT,
        unit_price NUMERIC,
        gst_rate NUMERIC,
        tax_rate NUMERIC
    )
    LOOP
        SELECT id, name, default_sale_price INTO v_product
        FROM public.products
        WHERE id = v_item.product_id AND is_active = true;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Product % not found or inactive.', v_item.product_id;
        END IF;

        SELECT special_price INTO v_special_price
        FROM public.customer_special_prices
        WHERE customer_id = p_customer_id
          AND product_id = v_item.product_id
          AND effective_from <= v_target_date
          AND (effective_to IS NULL OR effective_to >= v_target_date)
        ORDER BY effective_from DESC
        LIMIT 1;

        v_base_unit_price := COALESCE(v_special_price, v_product.default_sale_price);

        IF v_item.unit_price IS NOT NULL AND v_item.unit_price != v_base_unit_price THEN
            IF v_caller_role != 'owner' THEN
                RAISE EXCEPTION 'Unauthorized price override: only the business owner can authorize price overrides or custom discounts. Product: %, Standard: %, Submitted: %.',
                    v_product.name, v_base_unit_price, v_item.unit_price;
            END IF;

            IF v_item.unit_price < 0 THEN
                RAISE EXCEPTION 'Overridden unit price cannot be negative. Submitted: %.', v_item.unit_price;
            END IF;

            IF p_price_override_reason IS NULL OR length(trim(p_price_override_reason)) < 5 THEN
                RAISE EXCEPTION 'Price override requires a valid business reason (minimum 5 characters).';
            END IF;

            v_final_unit_price := v_item.unit_price;
            v_is_overridden := true;
        ELSE
            v_final_unit_price := v_base_unit_price;
            v_is_overridden := false;
        END IF;

        v_item_subtotal := v_final_unit_price * v_item.quantity;
        v_item_tax := 0.00;
        v_item_total := v_item_subtotal;

        v_subtotal := v_subtotal + v_item_subtotal;
    END LOOP;

    v_tax_total := 0.00;
    v_total_amount := v_subtotal;
    v_order_num := 'ORD-' || pg_catalog.to_char(CURRENT_DATE, 'YYYYMMDD') || '-' || pg_catalog.substr(gen_random_uuid()::text, 1, 6);

    -- 3. Insert master order record
    INSERT INTO public.orders (
        order_number,
        customer_id,
        delivery_address,
        delivery_date,
        assigned_staff_id,
        status,
        payment_status,
        subtotal,
        tax_total,
        total_amount,
        notes,
        idempotency_key,
        created_by
    ) VALUES (
        v_order_num,
        p_customer_id,
        COALESCE(p_delivery_address, v_customer.address),
        v_target_date,
        p_assigned_staff_id,
        CASE WHEN p_assigned_staff_id IS NOT NULL THEN 'ASSIGNED' ELSE 'PENDING' END,
        'UNPAID',
        v_subtotal,
        0.00,
        v_total_amount,
        p_notes,
        p_idempotency_key,
        v_caller_id
    ) RETURNING id INTO v_order_id;

    -- 4. Insert line items (0% GST)
    FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(
        product_id UUID,
        quantity INT,
        unit_price NUMERIC,
        gst_rate NUMERIC,
        tax_rate NUMERIC
    )
    LOOP
        SELECT id, name, default_sale_price INTO v_product
        FROM public.products
        WHERE id = v_item.product_id;

        SELECT special_price INTO v_special_price
        FROM public.customer_special_prices
        WHERE customer_id = p_customer_id
          AND product_id = v_item.product_id
          AND effective_from <= v_target_date
          AND (effective_to IS NULL OR effective_to >= v_target_date)
        ORDER BY effective_from DESC
        LIMIT 1;

        v_base_unit_price := COALESCE(v_special_price, v_product.default_sale_price);

        IF v_item.unit_price IS NOT NULL AND v_item.unit_price != v_base_unit_price AND v_caller_role = 'owner' THEN
            v_final_unit_price := v_item.unit_price;
            v_is_overridden := true;
        ELSE
            v_final_unit_price := v_base_unit_price;
            v_is_overridden := false;
        END IF;

        v_item_subtotal := v_final_unit_price * v_item.quantity;
        v_item_tax := 0.00;
        v_item_total := v_item_subtotal;

        INSERT INTO public.order_items (
            order_id,
            product_id,
            quantity,
            unit_price,
            tax_rate,
            tax_amount,
            total_amount,
            original_price,
            is_price_overridden,
            override_reason,
            authorized_by
        ) VALUES (
            v_order_id,
            v_item.product_id,
            v_item.quantity,
            v_final_unit_price,
            v_effective_gst_rate,
            v_item_tax,
            v_item_total,
            v_base_unit_price,
            v_is_overridden,
            CASE WHEN v_is_overridden THEN p_price_override_reason ELSE NULL END,
            CASE WHEN v_is_overridden THEN v_caller_id ELSE NULL END
        );
    END LOOP;

    -- 5. Create delivery stop if assigned to driver
    IF p_assigned_staff_id IS NOT NULL THEN
        INSERT INTO public.delivery_stops (
            order_id,
            assigned_staff_id,
            sequence_number,
            status
        ) VALUES (
            v_order_id,
            p_assigned_staff_id,
            1,
            'ASSIGNED'
        );
    END IF;

    -- 6. Create Accrual Sales Invoice (0% GST)
    v_invoice_num := 'INV-' || pg_catalog.to_char(CURRENT_DATE, 'YYYYMMDD') || '-' || pg_catalog.substr(gen_random_uuid()::text, 1, 6);
    INSERT INTO public.invoices (
        invoice_number,
        order_id,
        customer_id,
        subtotal,
        tax_amount,
        total_amount,
        balance_due,
        status,
        invoice_date
    ) VALUES (
        v_invoice_num,
        v_order_id,
        p_customer_id,
        v_subtotal,
        0.00,
        v_total_amount,
        v_total_amount,
        'UNPAID',
        CURRENT_DATE
    ) RETURNING id INTO v_invoice_id;

    -- 7. Update customer balance
    PERFORM public._internal_establish_rpc_context('rpc_create_customer_order', 'CUSTOMER_ORDER_BALANCE_ONLY');

    UPDATE public.customers
    SET current_balance = current_balance + v_total_amount,
        updated_at = pg_catalog.now()
    WHERE id = p_customer_id;

    PERFORM public._internal_clear_rpc_context();

    -- 8. Balanced Financial Ledger Accrual Entries
    INSERT INTO public.financial_ledger (
        entry_number, account_code, account_name, debit, credit,
        description, reference_type, reference_id, created_by
    ) VALUES (
        'LED-' || v_invoice_num || '-DR', '1110', 'Accounts Receivable',
        v_total_amount, 0.00,
        'Accrual invoice for order ' || v_order_num, 'INVOICE', v_invoice_id, v_caller_id
    );

    INSERT INTO public.financial_ledger (
        entry_number, account_code, account_name, debit, credit,
        description, reference_type, reference_id, created_by
    ) VALUES (
        'LED-' || v_invoice_num || '-CR-REV', '4010', 'Water Sales Revenue',
        0.00, v_subtotal,
        'Revenue from order ' || v_order_num, 'INVOICE', v_invoice_id, v_caller_id
    );

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'order_id', v_order_id,
        'order_number', v_order_num,
        'invoice_id', v_invoice_id,
        'invoice_number', v_invoice_num,
        'subtotal', v_subtotal,
        'tax_total', 0.00,
        'total_amount', v_total_amount,
        'status', CASE WHEN p_assigned_staff_id IS NOT NULL THEN 'ASSIGNED' ELSE 'PENDING' END
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.rpc_create_customer_order(UUID, TEXT, DATE, UUID, TEXT, JSONB, VARCHAR, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_create_customer_order(UUID, TEXT, DATE, UUID, TEXT, JSONB, VARCHAR, TEXT) TO authenticated, service_role;

-- Enforce stock check at delivery execution time
CREATE OR REPLACE FUNCTION public.rpc_execute_delivery_stop(
    p_stop_id uuid,
    p_actual_delivered integer,
    p_empty_jars integer,
    p_damaged_jars integer,
    p_payment_amount numeric DEFAULT 0.00,
    p_payment_method character varying DEFAULT NULL::character varying,
    p_notes text DEFAULT NULL::text,
    p_failure_reason text DEFAULT NULL::text,
    p_items jsonb DEFAULT NULL::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_stop RECORD;
    v_order RECORD;
    v_default_wh UUID;
    v_wh_location UUID;
    v_reusable_jar_id UUID;
    v_order_jar_qty INT := 0;
    v_jars_delivered INT := 0;
    v_payment_num VARCHAR(50);
    v_prev_total_custody INT := 0;
    v_new_custody INT := 0;
    v_caller_id UUID;
    v_item RECORD;
    v_inv RECORD;
    v_prod_name TEXT;
BEGIN
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        SELECT id INTO v_caller_id FROM public.profiles WHERE is_active = true ORDER BY (role = 'owner') DESC LIMIT 1;
    END IF;

    SELECT * INTO v_stop FROM public.delivery_stops WHERE id = p_stop_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Delivery stop % not found.', p_stop_id;
    END IF;

    SELECT * INTO v_order FROM public.orders WHERE id = v_stop.order_id FOR UPDATE;
    SELECT id, location_id INTO v_default_wh, v_wh_location FROM public.warehouses WHERE is_default = true LIMIT 1;
    SELECT id INTO v_reusable_jar_id FROM public.products WHERE is_reusable_jar = true LIMIT 1;

    -- When completing a delivery (not marking failed), verify warehouse stock is present
    IF p_failure_reason IS NULL OR length(trim(p_failure_reason)) = 0 THEN
        IF v_default_wh IS NULL THEN
            RAISE EXCEPTION 'Canonical warehouse configuration is missing.';
        END IF;

        FOR v_item IN
            SELECT oi.product_id, SUM(oi.quantity)::INT AS req_qty
            FROM public.order_items oi
            WHERE oi.order_id = v_order.id
            GROUP BY oi.product_id
            ORDER BY oi.product_id ASC
        LOOP
            SELECT * INTO v_inv
            FROM public.inventory_balances
            WHERE warehouse_id = v_default_wh AND product_id = v_item.product_id
            FOR UPDATE;

            SELECT name INTO v_prod_name FROM public.products WHERE id = v_item.product_id;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Insufficient warehouse stock for product "%". Available: 0, Required for delivery: %.',
                    COALESCE(v_prod_name, v_item.product_id::text), v_item.req_qty;
            END IF;

            IF v_inv.quantity_on_hand < v_item.req_qty THEN
                RAISE EXCEPTION 'Insufficient warehouse stock for product "%". Available: %, Required for delivery: %.',
                    COALESCE(v_prod_name, v_item.product_id::text), v_inv.quantity_on_hand, v_item.req_qty;
            END IF;
        END LOOP;
    END IF;

    SELECT COALESCE(SUM(oi.quantity), 0) INTO v_order_jar_qty
    FROM public.order_items oi
    JOIN public.products p ON p.id = oi.product_id
    WHERE oi.order_id = v_order.id AND p.is_reusable_jar = true;

    IF v_order_jar_qty = 0 THEN
        v_jars_delivered := 0;
    ELSE
        v_jars_delivered := p_actual_delivered;
    END IF;

    UPDATE public.delivery_stops
    SET status = CASE WHEN p_failure_reason IS NOT NULL AND length(trim(p_failure_reason)) > 0 THEN 'FAILED' ELSE 'COMPLETED' END,
        actual_delivered_quantity = p_actual_delivered,
        empty_jars_collected = COALESCE(p_empty_jars, 0),
        damaged_jars_collected = COALESCE(p_damaged_jars, 0),
        payment_collected = COALESCE(p_payment_amount, 0.00),
        payment_method = p_payment_method,
        notes = p_notes,
        failure_reason = p_failure_reason,
        executed_at = pg_catalog.now(),
        updated_at = pg_catalog.now()
    WHERE id = p_stop_id;

    IF p_failure_reason IS NULL OR length(trim(p_failure_reason)) = 0 THEN
        UPDATE public.orders
        SET status = 'DELIVERED',
            payment_status = CASE
                WHEN COALESCE(p_payment_amount, 0.00) >= total_amount THEN 'PAID'
                WHEN COALESCE(p_payment_amount, 0.00) > 0 THEN 'PARTIALLY_PAID'
                ELSE payment_status
            END,
            updated_at = pg_catalog.now()
        WHERE id = v_order.id;

        SELECT (COALESCE(total_full_jars_holding, 0) + COALESCE(total_empty_jars_holding, 0)) INTO v_prev_total_custody
        FROM public.customers WHERE id = v_order.customer_id;

        v_new_custody := greatest(0, COALESCE(v_prev_total_custody, 0) + v_jars_delivered - COALESCE(p_empty_jars, 0));

        UPDATE public.customers
        SET total_full_jars_holding = v_new_custody,
            total_empty_jars_holding = 0,
            total_damaged_jars_holding = total_damaged_jars_holding + COALESCE(p_damaged_jars, 0),
            current_balance = greatest(0.00, current_balance - COALESCE(p_payment_amount, 0.00)),
            updated_at = pg_catalog.now()
        WHERE id = v_order.customer_id;

        IF COALESCE(p_payment_amount, 0.00) > 0 THEN
            v_payment_num := 'PAY-' || pg_catalog.to_char(CURRENT_DATE, 'YYYYMMDD') || '-' || pg_catalog.substr(gen_random_uuid()::text, 1, 6);

            INSERT INTO public.customer_payments (
                payment_number,
                customer_id,
                order_id,
                amount,
                payment_method,
                collected_by_staff_id,
                payment_date,
                notes
            ) VALUES (
                v_payment_num,
                v_order.customer_id,
                v_order.id,
                p_payment_amount,
                COALESCE(p_payment_method, 'CASH'),
                v_caller_id,
                CURRENT_DATE,
                'Route delivery collection'
            );

            UPDATE public.invoices
            SET balance_due = greatest(0.00, balance_due - p_payment_amount),
                status = CASE WHEN (balance_due - p_payment_amount) <= 0 THEN 'PAID' ELSE 'PARTIALLY_PAID' END,
                updated_at = pg_catalog.now()
            WHERE order_id = v_order.id;
        END IF;

        FOR v_item IN SELECT product_id, quantity FROM public.order_items WHERE order_id = v_order.id LOOP
            UPDATE public.inventory_balances
            SET quantity_on_hand = quantity_on_hand - v_item.quantity,
                quantity_reserved = greatest(0, quantity_reserved - v_item.quantity),
                updated_at = pg_catalog.now()
            WHERE warehouse_id = v_default_wh AND product_id = v_item.product_id;
        END LOOP;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'status', CASE WHEN p_failure_reason IS NOT NULL AND length(trim(p_failure_reason)) > 0 THEN 'FAILED' ELSE 'COMPLETED' END,
        'customer_closing_holding', v_new_custody
    );
END;
$function$;

-- Safely cancel unreserved advance-booked orders
CREATE OR REPLACE FUNCTION public.rpc_cancel_customer_order(
    p_order_id UUID,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role VARCHAR;
    v_perms JSONB;
    v_order RECORD;
    v_default_wh UUID;
    v_wh_location UUID;
    v_item RECORD;
    v_inv_bal RECORD;
    v_remaining_res INT := 0;
    v_release_qty INT := 0;
    v_invoice RECORD;
    v_previously_paid NUMERIC(12,2) := 0.00;
    v_entry_num VARCHAR(50);
    v_cancelled_subtotal NUMERIC(12,2) := 0.00;
    v_cancelled_tax NUMERIC(12,2) := 0.00;
    v_cancelled_total NUMERIC(12,2) := 0.00;
    v_delivered_subtotal NUMERIC(12,2) := 0.00;
    v_delivered_tax NUMERIC(12,2) := 0.00;
    v_delivered_total NUMERIC(12,2) := 0.00;
    v_new_balance_due NUMERIC(12,2) := 0.00;
    v_new_inv_status VARCHAR(20);
    v_released_reservations_count INT := 0;
    v_line_cancelled_subtotal NUMERIC(12,2);
    v_line_cancelled_tax NUMERIC(12,2);
    v_line_delivered_subtotal NUMERIC(12,2);
    v_line_delivered_tax NUMERIC(12,2);
    v_reversal_exists BOOLEAN := false;
BEGIN
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Access denied: unauthenticated caller.';
    END IF;

    IF NOT public.is_active_user() THEN
        RAISE EXCEPTION 'Access denied: caller does not have an active profile.';
    END IF;

    v_caller_role := public.get_user_role();
    v_perms := public.get_staff_permissions();

    IF v_caller_role != 'owner' AND (v_perms->>'can_manage_orders')::boolean != true THEN
        RAISE EXCEPTION 'Access denied: caller does not have order cancellation authority.';
    END IF;

    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order % not found.', p_order_id;
    END IF;

    IF v_order.status = 'CANCELLED' THEN
        RETURN pg_catalog.jsonb_build_object(
            'success', true,
            'idempotent', true,
            'order_id', v_order.id,
            'order_number', v_order.order_number,
            'status', 'CANCELLED',
            'released_reservation', false
        );
    END IF;

    IF v_order.status = 'DELIVERED' THEN
        RAISE EXCEPTION 'Order % cannot be cancelled in "DELIVERED" status.', p_order_id;
    END IF;

    SELECT id, location_id INTO v_default_wh, v_wh_location
    FROM public.warehouses WHERE is_default = true LIMIT 1;
    IF v_default_wh IS NULL THEN
        RAISE EXCEPTION 'Default central warehouse not found.';
    END IF;

    PERFORM 1 FROM public.delivery_stops WHERE order_id = v_order.id ORDER BY id FOR UPDATE;
    PERFORM 1 FROM public.order_items WHERE order_id = v_order.id ORDER BY id FOR UPDATE;
    PERFORM 1 FROM public.inventory_balances
    WHERE warehouse_id = v_default_wh
      AND product_id IN (SELECT product_id FROM public.order_items WHERE order_id = v_order.id)
    ORDER BY product_id FOR UPDATE;
    PERFORM 1 FROM public.customers WHERE id = v_order.customer_id FOR UPDATE;
    SELECT * INTO v_invoice FROM public.invoices WHERE order_id = v_order.id FOR UPDATE;

    FOR v_item IN SELECT * FROM public.order_items WHERE order_id = v_order.id ORDER BY product_id
    LOOP
        v_remaining_res := v_item.quantity - COALESCE(v_item.delivered_quantity, 0);

        IF v_remaining_res > 0 THEN
            SELECT * INTO v_inv_bal
            FROM public.inventory_balances
            WHERE warehouse_id = v_default_wh AND product_id = v_item.product_id;

            IF FOUND AND v_inv_bal.quantity_reserved > 0 THEN
                v_release_qty := LEAST(v_inv_bal.quantity_reserved, v_remaining_res);
                UPDATE public.inventory_balances
                SET quantity_reserved = quantity_reserved - v_release_qty,
                    updated_at = pg_catalog.now()
                WHERE warehouse_id = v_default_wh AND product_id = v_item.product_id;

                v_released_reservations_count := v_released_reservations_count + 1;
            END IF;
        END IF;

        v_line_cancelled_subtotal := v_remaining_res * v_item.unit_price;
        v_line_cancelled_tax := pg_catalog.round(v_line_cancelled_subtotal * (v_item.tax_rate / 100.0), 2);
        v_cancelled_subtotal := v_cancelled_subtotal + v_line_cancelled_subtotal;
        v_cancelled_tax := v_cancelled_tax + v_line_cancelled_tax;

        v_line_delivered_subtotal := COALESCE(v_item.delivered_quantity, 0) * v_item.unit_price;
        v_line_delivered_tax := pg_catalog.round(v_line_delivered_subtotal * (v_item.tax_rate / 100.0), 2);
        v_delivered_subtotal := v_delivered_subtotal + v_line_delivered_subtotal;
        v_delivered_tax := v_delivered_tax + v_line_delivered_tax;
    END LOOP;

    v_cancelled_total := v_cancelled_subtotal + v_cancelled_tax;
    v_delivered_total := v_delivered_subtotal + v_delivered_tax;

    UPDATE public.orders
    SET status = 'CANCELLED',
        notes = CASE
            WHEN p_reason IS NOT NULL THEN COALESCE(notes, '') || ' [Cancelled: ' || p_reason || ']'
            ELSE notes
        END,
        updated_at = pg_catalog.now()
    WHERE id = v_order.id;

    UPDATE public.delivery_stops
    SET status = 'CANCELLED',
        failure_reason = COALESCE(p_reason, 'Order cancelled'),
        updated_at = pg_catalog.now()
    WHERE order_id = v_order.id AND status NOT IN ('COMPLETED', 'FAILED');

    IF v_invoice.id IS NOT NULL THEN
        SELECT COALESCE(SUM(amount), 0.00) INTO v_previously_paid
        FROM public.customer_payments
        WHERE order_id = v_order.id OR (v_invoice.id IS NOT NULL AND invoice_id = v_invoice.id);

        IF v_previously_paid = 0.00 AND v_invoice.status IN ('PAID', 'PARTIALLY_PAID') THEN
            v_previously_paid := pg_catalog.greatest(0.00, v_invoice.total_amount - v_invoice.balance_due);
        END IF;

        SELECT EXISTS (
            SELECT 1 FROM public.financial_ledger
            WHERE reference_id = v_invoice.id AND reference_type = 'REVERSAL'
        ) INTO v_reversal_exists;

        IF NOT v_reversal_exists AND v_cancelled_total > 0 THEN
            PERFORM public._internal_establish_rpc_context('rpc_cancel_customer_order', 'CUSTOMER_ORDER_BALANCE_ONLY');

            UPDATE public.customers
            SET current_balance = current_balance - v_cancelled_total,
                updated_at = pg_catalog.now()
            WHERE id = v_order.customer_id;

            PERFORM public._internal_clear_rpc_context();

            v_entry_num := 'REV-' || v_order.order_number;

            INSERT INTO public.financial_ledger (
                entry_number, entry_date, account_code, account_name,
                debit, credit, description, reference_type, reference_id, is_reversal, created_by
            ) VALUES (
                'LED-' || v_entry_num || '-AR', CURRENT_DATE, '1110', 'Accounts Receivable',
                0.00, v_cancelled_total,
                'Order Cancellation A/R Reversal: ' || v_order.order_number,
                'REVERSAL', v_invoice.id, true, v_caller_id
            );

            INSERT INTO public.financial_ledger (
                entry_number, entry_date, account_code, account_name,
                debit, credit, description, reference_type, reference_id, is_reversal, created_by
            ) VALUES (
                'LED-' || v_entry_num || '-REV', CURRENT_DATE, '4010', 'Water Sales Revenue',
                v_cancelled_subtotal, 0.00,
                'Order Cancellation Revenue Reversal: ' || v_order.order_number,
                'REVERSAL', v_invoice.id, true, v_caller_id
            );

            IF v_cancelled_tax > 0 THEN
                INSERT INTO public.financial_ledger (
                    entry_number, entry_date, account_code, account_name,
                    debit, credit, description, reference_type, reference_id, is_reversal, created_by
                ) VALUES (
                    'LED-' || v_entry_num || '-TAX', CURRENT_DATE, '2110', 'GST Output Payable',
                    v_cancelled_tax, 0.00,
                    'Order Cancellation GST Reversal: ' || v_order.order_number,
                    'REVERSAL', v_invoice.id, true, v_caller_id
                );
            END IF;
        END IF;

        IF v_delivered_total = 0.00 THEN
            UPDATE public.invoices
            SET status = 'CANCELLED',
                balance_due = 0.00,
                subtotal = 0.00,
                tax_amount = 0.00,
                total_amount = 0.00,
                updated_at = pg_catalog.now()
            WHERE id = v_invoice.id;

            UPDATE public.orders
            SET payment_status = CASE WHEN v_previously_paid > 0 THEN 'PAID' ELSE 'UNPAID' END,
                updated_at = pg_catalog.now()
            WHERE id = v_order.id;
        ELSE
            v_new_balance_due := pg_catalog.greatest(0.00, v_delivered_total - v_previously_paid);
            v_new_inv_status := CASE
                WHEN v_new_balance_due = 0.00 THEN 'PAID'
                WHEN v_previously_paid > 0 THEN 'PARTIALLY_PAID'
                ELSE 'UNPAID'
            END;

            UPDATE public.invoices
            SET subtotal = v_delivered_subtotal,
                tax_amount = v_delivered_tax,
                total_amount = v_delivered_total,
                balance_due = v_new_balance_due,
                status = v_new_inv_status,
                updated_at = pg_catalog.now()
            WHERE id = v_invoice.id;

            UPDATE public.orders
            SET payment_status = v_new_inv_status,
                updated_at = pg_catalog.now()
            WHERE id = v_order.id;
        END IF;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'order_id', v_order.id,
        'order_number', v_order.order_number,
        'status', 'CANCELLED',
        'cancelled_subtotal', v_cancelled_subtotal,
        'cancelled_tax', v_cancelled_tax,
        'cancelled_total', v_cancelled_total,
        'delivered_total', v_delivered_total,
        'released_reservation', (v_released_reservations_count > 0)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.rpc_cancel_customer_order(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_cancel_customer_order(UUID, TEXT) TO authenticated, service_role;
