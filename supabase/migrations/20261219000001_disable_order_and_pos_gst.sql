-- ==============================================================================
-- Migration: 20261219000001_disable_order_and_pos_gst.sql
-- Description: Remove GST calculation from customer orders, invoices, and POS
--              counter billing. All order and POS transactions use 0% GST.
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

    -- 4. Insert line items with pricing audit trail (0% GST)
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

    -- 6. Create Accrual Sales Invoice matching exact order totals (0% GST)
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

    -- 7. Establish internal RPC context for customer balance update
    PERFORM public._internal_establish_rpc_context('rpc_create_customer_order', 'CUSTOMER_ORDER_BALANCE_ONLY');

    UPDATE public.customers
    SET current_balance = current_balance + v_total_amount,
        updated_at = pg_catalog.now()
    WHERE id = p_customer_id;

    -- Clear context
    PERFORM public._internal_clear_rpc_context();

    -- 8. Balanced Financial Ledger Accrual Entries (no GST entry)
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

-- Update POS sale RPC to also enforce 0% GST on counter billing
CREATE OR REPLACE FUNCTION public.rpc_complete_pos_sale(
    p_items JSONB,
    p_payment_method VARCHAR,
    p_discount_amount NUMERIC DEFAULT 0.00,
    p_cash_tendered NUMERIC DEFAULT 0.00,
    p_idempotency_key VARCHAR DEFAULT NULL,
    p_notes TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_sale_id UUID;
    v_receipt_num VARCHAR(50);
    v_caller_id UUID;
    v_caller_role VARCHAR;
    v_perms JSONB;
    v_agg RECORD;
    v_item JSONB;
    v_product RECORD;
    v_inv RECORD;
    v_default_wh UUID;
    v_wh_location UUID;
    v_subtotal NUMERIC(12,2) := 0.00;
    v_tax_total NUMERIC(12,2) := 0.00;
    v_total_amount NUMERIC(12,2) := 0.00;
    v_item_qty INT;
    v_item_price NUMERIC(12,2);
    v_item_tax NUMERIC(12,2) := 0.00;
    v_change_due NUMERIC(12,2) := 0.00;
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

    IF v_caller_role != 'owner' AND (v_perms->>'can_pos')::boolean != true THEN
        RAISE EXCEPTION 'Access denied: caller does not have POS execution authority.';
    END IF;

    IF p_payment_method NOT IN ('CASH', 'UPI', 'CARD') THEN
        RAISE EXCEPTION 'Invalid payment method: %. Allowed methods are CASH, UPI, CARD.', p_payment_method;
    END IF;

    IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'POS sale must contain at least one item.';
    END IF;

    IF p_idempotency_key IS NOT NULL THEN
        SELECT id, receipt_number, total_amount, subtotal, tax_total, change_due
        INTO v_sale_id, v_receipt_num, v_total_amount, v_subtotal, v_tax_total, v_change_due
        FROM public.pos_sales
        WHERE idempotency_key = p_idempotency_key;

        IF FOUND THEN
            RETURN pg_catalog.jsonb_build_object(
                'success', true,
                'idempotent', true,
                'sale_id', v_sale_id,
                'receipt_number', v_receipt_num,
                'subtotal', v_subtotal,
                'tax_total', v_tax_total,
                'total_amount', v_total_amount,
                'change_due', v_change_due
            );
        END IF;
    END IF;

    SELECT id, location_id INTO v_default_wh, v_wh_location FROM public.warehouses WHERE is_default = true LIMIT 1;
    IF v_default_wh IS NULL THEN
        RAISE EXCEPTION 'Central warehouse is not configured.';
    END IF;

    FOR v_agg IN
        SELECT
            (elem->>'product_id')::uuid AS product_id,
            SUM((elem->>'quantity')::int) AS total_qty
        FROM jsonb_array_elements(p_items) AS elem
        GROUP BY (elem->>'product_id')::uuid
    LOOP
        IF v_agg.total_qty <= 0 THEN
            RAISE EXCEPTION 'Item quantity must be greater than zero.';
        END IF;

        SELECT * INTO v_product FROM public.products WHERE id = v_agg.product_id AND is_active = true;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Product % is invalid or inactive.', v_agg.product_id;
        END IF;

        SELECT * INTO v_inv FROM public.inventory_balances
        WHERE warehouse_id = v_default_wh AND product_id = v_product.id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Inventory record missing for product "%" in warehouse.', v_product.name;
        END IF;

        IF v_inv.quantity_on_hand < v_agg.total_qty THEN
            RAISE EXCEPTION 'Insufficient stock for product "%": available %, requested %.',
                v_product.name, v_inv.quantity_on_hand, v_agg.total_qty;
        END IF;
    END LOOP;

    -- Server-side authoritative pricing (0% GST)
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_item_qty := (v_item->>'quantity')::int;
        IF v_item_qty <= 0 THEN
            RAISE EXCEPTION 'Item quantity must be greater than zero.';
        END IF;

        SELECT * INTO v_product FROM public.products WHERE id = (v_item->>'product_id')::uuid;
        v_item_price := v_product.default_sale_price;
        IF v_item_price < 0 THEN
            RAISE EXCEPTION 'Product sale price cannot be negative.';
        END IF;

        v_subtotal := v_subtotal + (v_item_price * v_item_qty);
    END LOOP;

    IF p_discount_amount < 0 THEN
        RAISE EXCEPTION 'Discount amount cannot be negative.';
    END IF;

    IF p_discount_amount > v_subtotal THEN
        RAISE EXCEPTION 'Discount amount (%) cannot exceed subtotal (%).', p_discount_amount, v_subtotal;
    END IF;

    v_tax_total := 0.00;
    v_total_amount := v_subtotal - COALESCE(p_discount_amount, 0.00);
    IF v_total_amount < 0 THEN
        RAISE EXCEPTION 'Sale total amount cannot be negative.';
    END IF;

    IF p_payment_method = 'CASH' THEN
        IF p_cash_tendered < v_total_amount THEN
            RAISE EXCEPTION 'Cash tendered (%) is less than total amount (%).', p_cash_tendered, v_total_amount;
        END IF;
        v_change_due := p_cash_tendered - v_total_amount;
    ELSE
        p_cash_tendered := v_total_amount;
        v_change_due := 0.00;
    END IF;

    v_receipt_num := 'POS-' || pg_catalog.to_char(pg_catalog.now(), 'YYYYMMDD') || '-' || pg_catalog.substr(gen_random_uuid()::text, 1, 6);

    INSERT INTO public.pos_sales (
        receipt_number,
        subtotal,
        tax_total,
        discount_amount,
        total_amount,
        payment_method,
        cash_tendered,
        change_due,
        notes,
        staff_id,
        idempotency_key
    ) VALUES (
        v_receipt_num,
        v_subtotal,
        0.00,
        COALESCE(p_discount_amount, 0.00),
        v_total_amount,
        p_payment_method,
        p_cash_tendered,
        v_change_due,
        p_notes,
        v_caller_id,
        p_idempotency_key
    ) RETURNING id INTO v_sale_id;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_item_qty := (v_item->>'quantity')::int;
        SELECT * INTO v_product FROM public.products WHERE id = (v_item->>'product_id')::uuid;
        v_item_price := v_product.default_sale_price;

        INSERT INTO public.pos_sale_items (
            sale_id,
            product_id,
            product_name,
            quantity,
            unit_price,
            tax_rate,
            tax_amount,
            total_amount
        ) VALUES (
            v_sale_id,
            v_product.id,
            v_product.name,
            v_item_qty,
            v_item_price,
            0.00,
            0.00,
            v_item_price * v_item_qty
        );

        UPDATE public.inventory_balances
        SET quantity_on_hand = quantity_on_hand - v_item_qty,
            updated_at = pg_catalog.now()
        WHERE warehouse_id = v_default_wh AND product_id = v_product.id;

        INSERT INTO public.stock_movements (
            product_id,
            source_location_id,
            destination_location_id,
            quantity,
            movement_type,
            reference_type,
            reference_id,
            created_by
        ) VALUES (
            v_product.id,
            v_wh_location,
            NULL,
            v_item_qty,
            'POS_SALE',
            'POS_SALE',
            v_sale_id,
            v_caller_id
        );
    END LOOP;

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
        'LED-' || v_receipt_num || '-DR',
        CASE WHEN p_payment_method = 'CASH' THEN '1010' ELSE '1020' END,
        CASE WHEN p_payment_method = 'CASH' THEN 'Central Depot Cash Drawer' ELSE 'Bank Current Account' END,
        v_total_amount,
        0.00,
        'POS Walk-in Sale ' || v_receipt_num,
        'POS_SALE',
        v_sale_id,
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
        'LED-' || v_receipt_num || '-CR-REV',
        '4010',
        'POS Counter Sales Revenue',
        0.00,
        (v_subtotal - COALESCE(p_discount_amount, 0.00)),
        'Net Revenue for POS ' || v_receipt_num,
        'POS_SALE',
        v_sale_id,
        v_caller_id
    );

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'sale_id', v_sale_id,
        'receipt_number', v_receipt_num,
        'subtotal', v_subtotal,
        'tax_total', 0.00,
        'total_amount', v_total_amount,
        'change_due', v_change_due
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
