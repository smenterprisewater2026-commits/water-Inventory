-- Allow staff to update customer balances and jar custody ONLY when executed
-- through authorized SECURITY DEFINER RPCs (such as rpc_execute_delivery_stop,
-- rpc_record_customer_payment, rpc_record_jar_movement, etc.).
-- Direct table updates by staff remain strictly prohibited.

CREATE OR REPLACE FUNCTION public.protect_customer_financial_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_caller_role VARCHAR;
    v_stack TEXT;
    v_has_token BOOLEAN;
BEGIN
    v_caller_role := public.get_user_role();

    IF v_caller_role = 'staff' THEN
        IF NEW.credit_limit IS DISTINCT FROM OLD.credit_limit OR
           NEW.current_balance IS DISTINCT FROM OLD.current_balance OR
           NEW.total_full_jars_holding IS DISTINCT FROM OLD.total_full_jars_holding OR
           NEW.total_empty_jars_holding IS DISTINCT FROM OLD.total_empty_jars_holding OR
           NEW.total_deposit_held IS DISTINCT FROM OLD.total_deposit_held OR
           NEW.max_jar_limit IS DISTINCT FROM OLD.max_jar_limit OR
           NEW.payment_terms_days IS DISTINCT FROM OLD.payment_terms_days OR
           NEW.is_active IS DISTINCT FROM OLD.is_active OR
           NEW.location_id IS DISTINCT FROM OLD.location_id THEN

            -- Always keep credit_limit, max_jar_limit, payment_terms_days, is_active, location_id locked for staff
            IF NEW.credit_limit IS DISTINCT FROM OLD.credit_limit OR
               NEW.max_jar_limit IS DISTINCT FROM OLD.max_jar_limit OR
               NEW.payment_terms_days IS DISTINCT FROM OLD.payment_terms_days OR
               NEW.is_active IS DISTINCT FROM OLD.is_active OR
               NEW.location_id IS DISTINCT FROM OLD.location_id THEN
                RAISE EXCEPTION 'Access denied: staff cannot modify customer credit limits, jar limits, payment terms, active status, or location linkage.';
            END IF;

            -- Allow balance & jar holding changes when called from authorized RPCs
            GET DIAGNOSTICS v_stack = PG_CONTEXT;
            IF v_stack LIKE '%rpc_create_customer_with_location%'
               OR v_stack LIKE '%rpc_execute_delivery_stop%'
               OR v_stack LIKE '%rpc_create_customer_order%'
               OR v_stack LIKE '%rpc_update_customer_order%'
               OR v_stack LIKE '%rpc_cancel_customer_order%'
               OR v_stack LIKE '%rpc_record_jar_movement%'
               OR v_stack LIKE '%rpc_record_customer_payment%'
               OR v_stack LIKE '%rpc_settle_driver_cash%' THEN
                RETURN NEW;
            END IF;

            SELECT EXISTS (
                SELECT 1 FROM public.internal_rpc_auth_tokens
                WHERE txid = txid_current()
                  AND (authorized_user_id = auth.uid() OR auth.uid() IS NULL)
                  AND allowed_scope IN ('JAR_CUSTODY_ONLY', 'CUSTOMER_ORDER_BALANCE_ONLY', 'DELIVERY_STOP_EXECUTION', 'ALL_OPERATIONS')
            ) INTO v_has_token;

            IF NOT v_has_token THEN
                RAISE EXCEPTION 'Access denied: staff cannot modify customer credit limits, balances, jar limits, or location linkage directly.';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

NOTIFY pgrst, 'reload schema';
