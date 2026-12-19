-- ==============================================================================
-- Migration: 20261220000001_enable_audit_trail_triggers.sql
-- Description: Automatically log all critical INSERT, UPDATE, and DELETE
--              activity across business tables into public.audit_logs.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.fn_capture_audit_log()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor UUID;
  v_record_id UUID;
  v_old JSONB := NULL;
  v_new JSONB := NULL;
  v_action VARCHAR(20);
BEGIN
  -- Avoid logging internal deletes during full owner database reset if actor profile is missing
  SELECT auth.uid() INTO v_actor;
  IF v_actor IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_actor) THEN
    v_actor := NULL;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_action := 'INSERT';
    v_new := to_jsonb(NEW);
    v_record_id := COALESCE((v_new->>'id')::uuid, gen_random_uuid());
  ELSIF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    -- Skip noisy updated_at-only updates
    IF (v_old - 'updated_at') = (v_new - 'updated_at') THEN
      RETURN NEW;
    END IF;
    v_action := 'UPDATE';
    v_record_id := COALESCE((v_new->>'id')::uuid, (v_old->>'id')::uuid, gen_random_uuid());
  ELSIF TG_OP = 'DELETE' THEN
    v_action := 'DELETE';
    v_old := to_jsonb(OLD);
    v_record_id := COALESCE((v_old->>'id')::uuid, gen_random_uuid());
  ELSE
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Mask sensitive fields from audit snapshots
  IF v_old IS NOT NULL THEN
    v_old := v_old - 'login_pin';
  END IF;
  IF v_new IS NOT NULL THEN
    v_new := v_new - 'login_pin';
  END IF;

  INSERT INTO public.audit_logs (
    table_name,
    record_id,
    action,
    old_data,
    new_data,
    performed_by,
    created_at
  ) VALUES (
    TG_TABLE_NAME,
    v_record_id,
    v_action,
    v_old,
    v_new,
    v_actor,
    pg_catalog.now()
  );

  RETURN COALESCE(NEW, OLD);
EXCEPTION
  WHEN OTHERS THEN
    -- Never block core business transactions if audit logging fails
    RETURN COALESCE(NEW, OLD);
END;
$$;

DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY[
    'orders',
    'customers',
    'products',
    'inventory_balances',
    'delivery_stops',
    'customer_payments',
    'invoices',
    'pos_sales',
    'purchases',
    'suppliers',
    'supplier_payments',
    'expenses',
    'salary_payments',
    'salary_advances',
    'cash_handovers',
    'profiles',
    'business_settings',
    'stock_movements'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_%I ON public.%I;', v_table, v_table);
    EXECUTE format(
      'CREATE TRIGGER trg_audit_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.fn_capture_audit_log();',
      v_table,
      v_table
    );
  END LOOP;
END;
$$;
