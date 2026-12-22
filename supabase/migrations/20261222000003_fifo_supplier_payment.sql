-- Upgrade rpc_record_supplier_payment so general supplier payments
-- (p_purchase_id IS NULL) automatically FIFO-clear unpaid purchase orders,
-- bringing supplier due and PO balance_due cleanly to ₹0.00 everywhere.

CREATE OR REPLACE FUNCTION public.rpc_record_supplier_payment(
  p_supplier_id uuid,
  p_purchase_id uuid DEFAULT NULL::uuid,
  p_amount numeric DEFAULT 0.00,
  p_payment_method character varying DEFAULT 'BANK_TRANSFER'::character varying,
  p_payment_date date DEFAULT CURRENT_DATE,
  p_reference_number character varying DEFAULT NULL::character varying,
  p_notes text DEFAULT NULL::text
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_caller_id UUID;
    v_caller_role VARCHAR;
    v_perms JSONB;
    v_supplier RECORD;
    v_purchase RECORD;
    v_payment_id UUID;
    v_payment_num VARCHAR(50);
    v_new_paid NUMERIC(12,2);
    v_new_balance NUMERIC(12,2);
    v_remaining NUMERIC(12,2);
    v_apply NUMERIC(12,2);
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

    IF v_caller_role != 'owner' AND (v_perms->>'can_manage_suppliers')::boolean != true THEN
        RAISE EXCEPTION 'Access denied: caller does not have supplier payment authority.';
    END IF;

    IF p_amount <= 0 THEN
        RAISE EXCEPTION 'Payment amount must be greater than zero.';
    END IF;

    IF p_payment_method NOT IN ('CASH', 'UPI', 'BANK_TRANSFER') THEN
        RAISE EXCEPTION 'Invalid payment method: %. Allowed methods are CASH, UPI, BANK_TRANSFER.', p_payment_method;
    END IF;

    SELECT * INTO v_supplier FROM public.suppliers WHERE id = p_supplier_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Supplier % not found.', p_supplier_id;
    END IF;

    v_payment_num := 'SPAY-' || pg_catalog.to_char(CURRENT_DATE, 'YYYYMMDD') || '-' || pg_catalog.substr(gen_random_uuid()::text, 1, 6);

    INSERT INTO public.supplier_payments (
        payment_number, supplier_id, purchase_id, amount,
        payment_method, payment_date, reference_number, notes, created_by
    ) VALUES (
        v_payment_num, p_supplier_id, p_purchase_id, p_amount,
        p_payment_method, COALESCE(p_payment_date, CURRENT_DATE),
        p_reference_number, p_notes, v_caller_id
    ) RETURNING id INTO v_payment_id;

    UPDATE public.suppliers
    SET current_payable = pg_catalog.greatest(0.00, current_payable - p_amount),
        updated_at = pg_catalog.now()
    WHERE id = p_supplier_id;

    IF p_purchase_id IS NOT NULL THEN
        SELECT * INTO v_purchase FROM public.purchases WHERE id = p_purchase_id FOR UPDATE;
        IF FOUND THEN
            v_new_paid := v_purchase.amount_paid + p_amount;
            v_new_balance := pg_catalog.greatest(0.00, v_purchase.total_amount - v_new_paid);

            UPDATE public.purchases
            SET amount_paid = v_new_paid,
                balance_due = v_new_balance,
                payment_status = CASE
                    WHEN v_new_paid >= total_amount THEN 'PAID'
                    ELSE 'PARTIALLY_PAID'
                END,
                updated_at = pg_catalog.now()
            WHERE id = p_purchase_id;
        END IF;
    ELSE
        -- FIFO allocate general payment across oldest unpaid purchase orders
        v_remaining := p_amount;
        FOR v_purchase IN
            SELECT id, total_amount, amount_paid, balance_due
            FROM public.purchases
            WHERE supplier_id = p_supplier_id
              AND status <> 'CANCELLED'
              AND balance_due > 0
            ORDER BY purchase_date ASC, created_at ASC
            FOR UPDATE
        LOOP
            EXIT WHEN v_remaining <= 0;
            v_apply := LEAST(v_remaining, v_purchase.balance_due);
            v_new_paid := v_purchase.amount_paid + v_apply;
            v_new_balance := pg_catalog.greatest(0.00, v_purchase.total_amount - v_new_paid);

            UPDATE public.purchases
            SET amount_paid = v_new_paid,
                balance_due = v_new_balance,
                payment_status = CASE
                    WHEN v_new_balance <= 0 THEN 'PAID'
                    ELSE 'PARTIALLY_PAID'
                END,
                updated_at = pg_catalog.now()
            WHERE id = v_purchase.id;

            v_remaining := v_remaining - v_apply;
        END LOOP;
    END IF;

    INSERT INTO public.financial_ledger (
        entry_number, account_code, account_name, debit, credit,
        description, reference_type, reference_id, created_by
    ) VALUES (
        'LED-' || v_payment_num || '-DR', '2010', 'Accounts Payable',
        p_amount, 0.00,
        'Payment to supplier ' || v_supplier.name || ' (' || v_payment_num || ')',
        'PURCHASE', v_payment_id, v_caller_id
    );

    INSERT INTO public.financial_ledger (
        entry_number, account_code, account_name, debit, credit,
        description, reference_type, reference_id, created_by
    ) VALUES (
        'LED-' || v_payment_num || '-CR',
        CASE WHEN p_payment_method = 'CASH' THEN '1010' ELSE '1020' END,
        CASE WHEN p_payment_method = 'CASH' THEN 'Central Depot Cash Drawer' ELSE 'Bank Current Account' END,
        0.00, p_amount,
        'Disbursement for supplier payment ' || v_payment_num,
        'PURCHASE', v_payment_id, v_caller_id
    );

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'payment_id', v_payment_id,
        'payment_number', v_payment_num,
        'amount', p_amount
    );
END;
$function$;

NOTIFY pgrst, 'reload schema';
