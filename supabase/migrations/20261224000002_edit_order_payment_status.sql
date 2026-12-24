-- Extend rpc_update_customer_order with optional p_payment_status so the owner
-- can correct a mistakenly marked PAID order back to UNPAID (or vice versa),
-- atomically updating orders, delivery_stops, customer_payments, invoices, and
-- customers.current_balance across the entire application.

DROP FUNCTION IF EXISTS public.rpc_update_customer_order(uuid, text, date, uuid, text, jsonb);

CREATE OR REPLACE FUNCTION public.rpc_update_customer_order(
  p_order_id uuid,
  p_delivery_address text,
  p_delivery_date date,
  p_assigned_staff_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_items jsonb DEFAULT '[]'::jsonb,
  p_payment_status character varying DEFAULT NULL,
  p_payment_method character varying DEFAULT 'CASH'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_warehouse_id uuid;
  v_warehouse_loc_id uuid;
  v_customer_loc_id uuid;
  v_invoice public.invoices%ROWTYPE;
  v_has_invoice boolean := false;
  v_is_delivered boolean := false;
  v_new_total numeric(12,2) := 0;
  v_paid_amount numeric(12,2) := 0;
  v_new_balance_due numeric(12,2) := 0;
  v_old_balance_due numeric(12,2) := 0;
  v_balance_delta numeric(12,2) := 0;
  v_new_payment_status varchar := 'UNPAID';
  v_item jsonb;
  v_pid uuid;
  v_qty integer;
  v_price numeric(12,2);
  v_line_total numeric(12,2);
  v_prod public.products%ROWTYPE;
  v_old_qty integer;
  v_new_qty integer;
  v_diff integer;
  v_jar_diff integer := 0;
  v_on_hand integer;
  v_seen_pids uuid[] := ARRAY[]::uuid[];
  v_all_pids uuid[];
  v_pay_num varchar;
  v_method varchar;
  v_old_was_paid boolean := false;
  v_old_total numeric(12,2) := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to edit orders.';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;

  IF v_order.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Cancelled orders cannot be edited.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one product item is required.';
  END IF;

  v_is_delivered := (v_order.status = 'DELIVERED' OR v_order.status = 'PARTIALLY_DELIVERED');
  v_old_was_paid := (v_order.payment_status = 'PAID');
  v_old_total := COALESCE(v_order.total_amount, 0);

  v_method := CASE
    WHEN UPPER(COALESCE(p_payment_method, 'CASH')) IN ('CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE')
      THEN UPPER(COALESCE(p_payment_method, 'CASH'))
    ELSE 'CASH'
  END;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_pid := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    v_price := ROUND((v_item->>'unit_price')::numeric, 2);

    IF v_pid IS NULL OR v_qty IS NULL OR v_qty <= 0 OR v_price IS NULL OR v_price < 0 THEN
      RAISE EXCEPTION 'Invalid product item in order edit payload.';
    END IF;

    IF v_pid = ANY(v_seen_pids) THEN
      RAISE EXCEPTION 'Duplicate product in order edit payload.';
    END IF;
    v_seen_pids := array_append(v_seen_pids, v_pid);

    SELECT * INTO v_prod FROM public.products WHERE id = v_pid;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % not found.', v_pid;
    END IF;

    v_new_total := v_new_total + ROUND(v_qty * v_price, 2);
  END LOOP;

  SELECT id, location_id INTO v_warehouse_id, v_warehouse_loc_id
  FROM public.warehouses
  WHERE is_default = true
  LIMIT 1;

  SELECT location_id INTO v_customer_loc_id
  FROM public.customers
  WHERE id = v_order.customer_id;

  SELECT ARRAY(
    SELECT DISTINCT pid FROM (
      SELECT product_id AS pid FROM public.order_items WHERE order_id = p_order_id
      UNION
      SELECT unnest(v_seen_pids) AS pid
    ) s
  ) INTO v_all_pids;

  IF v_is_delivered AND v_warehouse_id IS NOT NULL THEN
    FOREACH v_pid IN ARRAY v_all_pids
    LOOP
      SELECT COALESCE(quantity, 0) INTO v_old_qty
      FROM public.order_items
      WHERE order_id = p_order_id AND product_id = v_pid;
      v_old_qty := COALESCE(v_old_qty, 0);

      v_new_qty := 0;
      FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
      LOOP
        IF (v_item->>'product_id')::uuid = v_pid THEN
          v_new_qty := (v_item->>'quantity')::integer;
        END IF;
      END LOOP;

      v_diff := v_new_qty - v_old_qty;

      IF v_diff <> 0 THEN
        SELECT * INTO v_prod FROM public.products WHERE id = v_pid;

        IF v_diff > 0 THEN
          SELECT quantity_on_hand INTO v_on_hand
          FROM public.inventory_balances
          WHERE warehouse_id = v_warehouse_id AND product_id = v_pid
          FOR UPDATE;

          IF COALESCE(v_on_hand, 0) < v_diff THEN
            RAISE EXCEPTION 'Insufficient warehouse stock for %: need % more, available %.',
              v_prod.name, v_diff, COALESCE(v_on_hand, 0);
          END IF;

          UPDATE public.inventory_balances
          SET quantity_on_hand = quantity_on_hand - v_diff, updated_at = now()
          WHERE warehouse_id = v_warehouse_id AND product_id = v_pid;

          INSERT INTO public.stock_movements (
            product_id, source_location_id, destination_location_id,
            quantity, movement_type, reference_type, reference_id, notes, created_by
          ) VALUES (
            v_pid, v_warehouse_loc_id, v_customer_loc_id,
            v_diff, 'ADJUSTMENT_OUT', 'ORDER', p_order_id,
            'Order edit increased qty for ' || v_order.order_number, v_user_id
          );
        ELSE
          INSERT INTO public.inventory_balances (warehouse_id, product_id, quantity_on_hand, quantity_reserved)
          VALUES (v_warehouse_id, v_pid, ABS(v_diff), 0)
          ON CONFLICT (warehouse_id, product_id)
          DO UPDATE SET quantity_on_hand = public.inventory_balances.quantity_on_hand + ABS(v_diff),
                        updated_at = now();

          INSERT INTO public.stock_movements (
            product_id, source_location_id, destination_location_id,
            quantity, movement_type, reference_type, reference_id, notes, created_by
          ) VALUES (
            v_pid, v_customer_loc_id, v_warehouse_loc_id,
            ABS(v_diff), 'ADJUSTMENT_IN', 'ORDER', p_order_id,
            'Order edit decreased qty for ' || v_order.order_number, v_user_id
          );
        END IF;

        IF v_prod.is_reusable_jar THEN
          v_jar_diff := v_jar_diff + v_diff;
        END IF;
      END IF;
    END LOOP;

    IF v_jar_diff <> 0 THEN
      UPDATE public.customers
      SET total_full_jars_holding = GREATEST(0, total_full_jars_holding + v_jar_diff),
          updated_at = now()
      WHERE id = v_order.customer_id;
    END IF;
  END IF;

  DELETE FROM public.order_items WHERE order_id = p_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_pid := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    v_price := ROUND((v_item->>'unit_price')::numeric, 2);
    v_line_total := ROUND(v_qty * v_price, 2);

    INSERT INTO public.order_items (
      order_id, product_id, quantity, unit_price,
      tax_rate, tax_amount, total_amount, delivered_quantity
    ) VALUES (
      p_order_id, v_pid, v_qty, v_price,
      0, 0, v_line_total, CASE WHEN v_is_delivered THEN v_qty ELSE 0 END
    );
  END LOOP;

  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE order_id = p_order_id
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  v_has_invoice := FOUND;

  -- Explicit payment status override by Owner (PAID <-> UNPAID)
  IF p_payment_status IS NOT NULL AND UPPER(p_payment_status) IN ('UNPAID', 'PAID') THEN
    IF UPPER(p_payment_status) = 'UNPAID' THEN
      -- Remove mistakenly recorded payment rows for this order/invoice
      DELETE FROM public.customer_payments
      WHERE order_id = p_order_id OR (v_has_invoice AND invoice_id = v_invoice.id);

      -- Reset delivery_stops payment collected to 0
      UPDATE public.delivery_stops
      SET payment_collected = 0,
          payment_method = 'CREDIT',
          updated_at = now()
      WHERE order_id = p_order_id;

      v_paid_amount := 0;
      v_new_payment_status := 'UNPAID';
    ELSIF UPPER(p_payment_status) = 'PAID' THEN
      SELECT COALESCE(SUM(amount), 0) INTO v_paid_amount
      FROM public.customer_payments
      WHERE order_id = p_order_id OR (v_has_invoice AND invoice_id = v_invoice.id);

      IF v_paid_amount < v_new_total THEN
        v_pay_num := 'PAY-' || to_char(CURRENT_DATE, 'YYYYMMDD') || '-' || substr(gen_random_uuid()::text, 1, 6);
        INSERT INTO public.customer_payments (
          payment_number, customer_id, invoice_id, order_id,
          amount, payment_method, payment_date, notes, created_by
        ) VALUES (
          v_pay_num, v_order.customer_id,
          CASE WHEN v_has_invoice THEN v_invoice.id ELSE NULL END,
          p_order_id,
          ROUND(v_new_total - v_paid_amount, 2),
          v_method,
          CURRENT_DATE,
          'Marked paid via Edit Order (' || v_order.order_number || ')',
          v_user_id
        );
        v_paid_amount := v_new_total;
      END IF;

      UPDATE public.delivery_stops
      SET payment_collected = v_new_total,
          payment_method = CASE WHEN v_method IN ('CASH', 'UPI') THEN v_method ELSE 'CASH' END,
          updated_at = now()
      WHERE order_id = p_order_id AND status = 'COMPLETED';

      v_new_payment_status := 'PAID';
    END IF;
  ELSE
    SELECT COALESCE(SUM(amount), 0) INTO v_paid_amount
    FROM public.customer_payments
    WHERE order_id = p_order_id OR (v_has_invoice AND invoice_id = v_invoice.id);

    IF v_paid_amount >= v_new_total AND v_new_total > 0 THEN
      v_new_payment_status := 'PAID';
    ELSIF v_paid_amount > 0 THEN
      v_new_payment_status := 'PARTIALLY_PAID';
    ELSE
      v_new_payment_status := 'UNPAID';
    END IF;
  END IF;

  UPDATE public.orders
  SET delivery_address = COALESCE(NULLIF(TRIM(p_delivery_address), ''), delivery_address),
      delivery_date = COALESCE(p_delivery_date, delivery_date),
      assigned_staff_id = p_assigned_staff_id,
      notes = p_notes,
      subtotal = v_new_total,
      tax_total = 0,
      total_amount = v_new_total,
      payment_status = v_new_payment_status,
      status = CASE
        WHEN v_is_delivered THEN status
        WHEN p_assigned_staff_id IS NOT NULL AND status = 'PENDING' THEN 'ASSIGNED'
        WHEN p_assigned_staff_id IS NULL AND status = 'ASSIGNED' THEN 'PENDING'
        ELSE status
      END,
      updated_at = now()
  WHERE id = p_order_id;

  IF NOT v_is_delivered AND p_assigned_staff_id IS NOT NULL THEN
    UPDATE public.delivery_stops
    SET assigned_staff_id = p_assigned_staff_id,
        updated_at = now()
    WHERE order_id = p_order_id AND status IN ('ASSIGNED', 'EN_ROUTE');
  END IF;

  IF v_has_invoice THEN
    v_old_balance_due := COALESCE(v_invoice.balance_due, 0);
    v_new_balance_due := GREATEST(0, v_new_total - v_paid_amount);
    v_balance_delta := v_new_balance_due - v_old_balance_due;

    UPDATE public.invoices
    SET subtotal = v_new_total,
        tax_amount = 0,
        total_amount = v_new_total,
        balance_due = v_new_balance_due,
        status = v_new_payment_status,
        updated_at = now()
    WHERE id = v_invoice.id;

    DELETE FROM public.invoice_items WHERE invoice_id = v_invoice.id;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
      v_pid := (v_item->>'product_id')::uuid;
      v_qty := (v_item->>'quantity')::integer;
      v_price := ROUND((v_item->>'unit_price')::numeric, 2);
      v_line_total := ROUND(v_qty * v_price, 2);
      SELECT name INTO v_prod.name FROM public.products WHERE id = v_pid;

      INSERT INTO public.invoice_items (
        invoice_id, product_id, description, quantity,
        unit_price, tax_rate, tax_amount, total_amount
      ) VALUES (
        v_invoice.id, v_pid, v_prod.name, v_qty,
        v_price, 0, 0, v_line_total
      );
    END LOOP;

    IF v_balance_delta <> 0 THEN
      UPDATE public.customers
      SET current_balance = GREATEST(0, current_balance + v_balance_delta),
          updated_at = now()
      WHERE id = v_order.customer_id;
    END IF;
  ELSIF p_payment_status IS NOT NULL AND UPPER(p_payment_status) = 'UNPAID' AND v_old_was_paid AND v_is_delivered THEN
    -- Fallback if a delivered order had no linked invoice row
    v_balance_delta := v_new_total;
    UPDATE public.customers
    SET current_balance = GREATEST(0, current_balance + v_balance_delta),
        updated_at = now()
    WHERE id = v_order.customer_id;
  ELSIF p_payment_status IS NOT NULL AND UPPER(p_payment_status) = 'PAID' AND NOT v_old_was_paid AND v_is_delivered THEN
    v_balance_delta := -v_old_total;
    UPDATE public.customers
    SET current_balance = GREATEST(0, current_balance + v_balance_delta),
        updated_at = now()
    WHERE id = v_order.customer_id;
  END IF;

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'subtotal', v_new_total,
    'total_amount', v_new_total,
    'payment_status', v_new_payment_status,
    'balance_delta', v_balance_delta,
    'jar_delta', v_jar_diff
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_update_customer_order(uuid, text, date, uuid, text, jsonb, character varying, character varying) TO authenticated;
NOTIFY pgrst, 'reload schema';
