-- ==============================================================================
-- Migration: 20261218000001_owner_order_gst_override.sql
-- Description: Allow business owner to disable GST (set tax rate to 0%) on
--              individual order items during order creation, while preserving
--              authoritative product tax rates for staff and non-exempt items.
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
    v_effective_gst_rate NUMERIC(5,2);
    v_item_subtotal NUMERIC(12,2);
    v_item_tax NUMERIC(12,2);
    v_item_total NUMERIC(12,2);
    v_existing_order_id UUID;
    v_existing_order_num VARCHAR(50);
    v_existing_total NUMERIC(12,2);
    v_client_tax NUMERIC(12,2);
    v_target_date DATE;
    v_inv RECORD;
    v_avail_stock INT;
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

    -- Concurrency-Safe Idempotency: acquire transactional advisory lock on hash of key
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

    -- Resolve canonical warehouse
    SELECT id, location_id INTO v_default_wh_id, v_wh_location_id
    FROM public.warehouses
    WHERE is_default = true
    LIMIT 1;

    IF v_default_wh_id IS NULL OR v_wh_location_id IS NULL THEN
        RAISE EXCEPTION 'Canonical warehouse configuration is missing.';
    END IF;

    v_target_date := COALESCE(p_delivery_date, CURRENT_DATE);

    -- Lock customer record FOR UPDATE
    SELECT * INTO v_customer FROM public.customers WHERE id = p_customer_id AND is_active = true FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Customer not found or inactive.';
    END IF;

    -- 1. DETERMINISTIC INVENTORY ROW LOCKING & AVAILABILITY VALIDATION
    FOR v_req_item IN
        SELECT (x.product_id)::UUID as product_id, SUM(x.quantity)::INT as total_req_qty
        FROM jsonb_to_recordset(p_items) AS x(product_id UUID, quantity INT)
        GROUP BY x.product_id
        ORDER BY x.product_id ASC
    LOOP
        IF v_req_item.total_req_qty <= 0 THEN
            RAISE EXCEPTION 'Quantity for product % must be greater than zero.', v_req_item.product_id;
        END IF;

        SELECT * INTO v_inv
        FROM public.inventory_balances
        WHERE warehouse_id = v_default_wh_id AND product_id = v_req_item.product_id
        FOR UPDATE;

        IF NOT FOUND THEN
            SELECT name INTO v_product FROM public.products WHERE id = v_req_item.product_id;
            RAISE EXCEPTION 'Insufficient available inventory for product "%". Requested: %, Available: 0 (No warehouse stock record).',
                COALESCE(v_product.name, v_req_item.product_id::text), v_req_item.total_req_qty;
        END IF;

        v_avail_stock := v_inv.quantity_on_hand - v_inv.quantity_reserved;
        IF v_avail_stock < v_req_item.total_req_qty THEN
            SELECT name INTO v_product FROM public.products WHERE id = v_req_item.product_id;
            RAISE EXCEPTION 'Insufficient available inventory for product "%". Requested: %, Available: % (On-hand: %, Reserved: %).',
                COALESCE(v_product.name, v_req_item.product_id::text), v_req_item.total_req_qty, v_avail_stock, v_inv.quantity_on_hand, v_inv.quantity_reserved;
        END IF;

        UPDATE public.inventory_balances
        SET quantity_reserved = quantity_reserved + v_req_item.total_req_qty,
            updated_at = pg_catalog.now()
        WHERE id = v_inv.id;
    END LOOP;

    -- 2. Calculate order totals using authoritative pricing and GST configuration
    FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(
        product_id UUID,
        quantity INT,
        unit_price NUMERIC,
        gst_rate NUMERIC,
        tax_rate NUMERIC
    )
    LOOP
        SELECT id, name, default_sale_price, gst_rate INTO v_product
        FROM public.products
        WHERE id = v_item.product_id AND is_active = true;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Product % not found or inactive.', v_item.product_id;
        END IF;

        -- Authoritative GST rate validation with owner-only 0% exemption option
        v_client_tax := COALESCE(v_item.tax_rate, v_item.gst_rate);
        IF v_client_tax IS NULL OR v_client_tax = v_product.gst_rate THEN
            v_effective_gst_rate := v_product.gst_rate;
        ELSIF v_client_tax = 0 AND v_product.gst_rate > 0 THEN
            IF v_caller_role != 'owner' THEN
                RAISE EXCEPTION 'Unauthorized GST exemption: only the business owner can disable GST on an order item.';
            END IF;
            v_effective_gst_rate := 0.00;
        ELSE
            RAISE EXCEPTION 'Invalid tax rate submitted (%). Authoritative tax rate is %.',
                v_client_tax, v_product.gst_rate;
        END IF;

        -- Active date-range special price
        SELECT special_price INTO v_special_price
        FROM public.customer_special_prices
        WHERE customer_id = p_customer_id
          AND product_id = v_item.product_id
          AND effective_from <= v_target_date
          AND (effective_to IS NULL OR effective_to >= v_target_date)
        ORDER BY effective_from DESC
        LIMIT 1;

        v_base_unit_price := COALESCE(v_special_price, v_product.default_sale_price);

        -- Owner-only price overrides with mandatory reason validation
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
        v_item_tax := pg_catalog.round(v_item_subtotal * (v_effective_gst_rate / 100.0), 2);
        v_item_total := v_item_subtotal + v_item_tax;

        v_subtotal := v_subtotal + v_item_subtotal;
        v_tax_total := v_tax_total + v_item_tax;
    END LOOP;

    v_total_amount := v_subtotal + v_tax_total;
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
        v_tax_total,
        v_total_amount,
        p_notes,
        p_idempotency_key,
        v_caller_id
    ) RETURNING id INTO v_order_id;

    -- 4. Insert line items with pricing & GST audit trail
    FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(
        product_id UUID,
        quantity INT,
        unit_price NUMERIC,
        gst_rate NUMERIC,
        tax_rate NUMERIC
    )
    LOOP
        SELECT id, name, default_sale_price, gst_rate INTO v_product
        FROM public.products
        WHERE id = v_item.product_id;

        v_client_tax := COALESCE(v_item.tax_rate, v_item.gst_rate);
        IF v_client_tax = 0 AND v_product.gst_rate > 0 AND v_caller_role = 'owner' THEN
            v_effective_gst_rate := 0.00;
        ELSE
            v_effective_gst_rate := v_product.gst_rate;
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

        IF v_item.unit_price IS NOT NULL AND v_item.unit_price != v_base_unit_price AND v_caller_role = 'owner' THEN
            v_final_unit_price := v_item.unit_price;
            v_is_overridden := true;
        ELSE
            v_final_unit_price := v_base_unit_price;
            v_is_overridden := false;
        END IF;

        v_item_subtotal := v_final_unit_price * v_item.quantity;
        v_item_tax := pg_catalog.round(v_item_subtotal * (v_effective_gst_rate / 100.0), 2);
        v_item_total := v_item_subtotal + v_item_tax;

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

    -- 6. Create Accrual Sales Invoice matching exact order totals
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
        v_tax_total,
        v_total_amount,
        v_total_amount,
        'UNPAID',
        CURRENT_DATE
    ) RETURNING id INTO v_invoice_id;

    -- 7. Establish internal RPC context for customer balance update
    PERFORM public._internal_establish_rpc_context('rpc_create_customer_order', 'CUSTOMER_ORDER_BALANCE_ONLY');

    UPDATE public.customers
    SET current_balance = current_balance + v_total_amount,
        updated_at = pg_catalog.now()
    WHERE id = p_customer_id;

    -- Clear context
    PERFORM public._internal_clear_rpc_context();

    -- 8. Balanced Financial Ledger Accrual Entries
    INSERT INTO public.financial_ledger (
        entry_number,
        account_code,
        account_name,
        debit,
        credit,
        description,
        reference_type,
        reference_id,
        created_by
    ) VALUES (
        'LED-' || v_invoice_num || '-DR',
        '1110',
        'Accounts Receivable',
        v_total_amount,
        0.00,
        'Accrual invoice for order ' || v_order_num,
        'INVOICE',
        v_invoice_id,
        v_caller_id
    );

    INSERT INTO public.financial_ledger (
        entry_number,
        account_code,
        account_name,
        debit,
        credit,
        description,
        reference_type,
        reference_id,
        created_by
    ) VALUES (
        'LED-' || v_invoice_num || '-CR-REV',
        '4010',
        'Water Sales Revenue',
        0.00,
        v_subtotal,
        'Revenue from order ' || v_order_num,
        'INVOICE',
        v_invoice_id,
        v_caller_id
    );

    IF v_tax_total > 0 THEN
        INSERT INTO public.financial_ledger (
            entry_number,
            account_code,
            account_name,
            debit,
            credit,
            description,
            reference_type,
            reference_id,
            created_by
        ) VALUES (
            'LED-' || v_invoice_num || '-CR-TAX',
            '2110',
            'GST Output Payable',
            0.00,
            v_tax_total,
            'GST liability from order ' || v_order_num,
            'INVOICE',
            v_invoice_id,
            v_caller_id
        );
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'order_id', v_order_id,
        'order_number', v_order_num,
        'invoice_id', v_invoice_id,
        'invoice_number', v_invoice_num,
        'subtotal', v_subtotal,
        'tax_total', v_tax_total,
        'total_amount', v_total_amount,
        'status', CASE WHEN p_assigned_staff_id IS NOT NULL THEN 'ASSIGNED' ELSE 'PENDING' END
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.rpc_create_customer_order(UUID, TEXT, DATE, UUID, TEXT, JSONB, VARCHAR, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_create_customer_order(UUID, TEXT, DATE, UUID, TEXT, JSONB, VARCHAR, TEXT) TO authenticated, service_role;
