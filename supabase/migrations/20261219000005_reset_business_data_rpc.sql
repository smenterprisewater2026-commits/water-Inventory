-- ==============================================================================
-- Migration: 20261219000005_reset_business_data_rpc.sql
-- Description: Owner-only RPC to reset all operational business data to zero
--              (orders, customers, suppliers, staff, stock, ledger, expenses,
--              salaries, POS sales) while preserving the owner account,
--              business_settings, default warehouse, and product catalog SKUs.
--              Includes WHERE true on every DELETE/UPDATE for Supabase safeupdate.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.rpc_reset_business_data()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id UUID;
  v_caller_role VARCHAR;
  v_deleted_staff_ids UUID[] := ARRAY[]::UUID[];
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Access denied: unauthenticated caller.';
  END IF;

  v_caller_role := public.get_user_role();
  IF v_caller_role != 'owner' THEN
    RAISE EXCEPTION 'Access denied: only the business owner can reset database data.';
  END IF;

  -- Collect non-owner staff IDs so the caller can also remove their auth users
  SELECT COALESCE(array_agg(id), ARRAY[]::UUID[])
    INTO v_deleted_staff_ids
  FROM public.profiles
  WHERE role != 'owner';

  -- Clear operational & financial tables in FK-safe order (WHERE true satisfies safeupdate)
  DELETE FROM public.delivery_stop_items WHERE true;
  DELETE FROM public.delivery_stops WHERE true;
  DELETE FROM public.customer_payments WHERE true;
  DELETE FROM public.invoice_items WHERE true;
  DELETE FROM public.invoices WHERE true;
  DELETE FROM public.historical_order_reconciliation_flags WHERE true;
  DELETE FROM public.order_items WHERE true;
  DELETE FROM public.orders WHERE true;
  DELETE FROM public.pos_sale_items WHERE true;
  DELETE FROM public.pos_sales WHERE true;
  DELETE FROM public.purchase_items WHERE true;
  DELETE FROM public.supplier_payments WHERE true;
  DELETE FROM public.purchases WHERE true;
  DELETE FROM public.expenses WHERE true;
  DELETE FROM public.salary_advances WHERE true;
  DELETE FROM public.salary_payments WHERE true;
  DELETE FROM public.cash_handovers WHERE true;
  DELETE FROM public.financial_ledger WHERE true;
  DELETE FROM public.stock_movements WHERE true;
  DELETE FROM public.jar_custody_movements WHERE true;
  DELETE FROM public.customer_special_prices WHERE true;
  DELETE FROM public.audit_logs WHERE true;
  DELETE FROM public.customers WHERE true;
  DELETE FROM public.suppliers WHERE true;

  -- Remove non-warehouse locations (customer/supplier/vehicle/scrap)
  DELETE FROM public.locations
  WHERE type != 'WAREHOUSE';

  -- Reset all warehouse stock quantities and asset value to zero (keep catalog SKUs!)
  UPDATE public.inventory_balances
  SET quantity_on_hand = 0,
      quantity_reserved = 0,
      updated_at = pg_catalog.now()
  WHERE true;

  UPDATE public.products
  SET cost_price = 0.00,
      updated_at = pg_catalog.now()
  WHERE true;

  -- Remove all staff profiles (keep owner profile!)
  DELETE FROM public.profiles
  WHERE role != 'owner';

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'deleted_staff_ids', to_jsonb(v_deleted_staff_ids)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_reset_business_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_reset_business_data() TO authenticated, service_role;
