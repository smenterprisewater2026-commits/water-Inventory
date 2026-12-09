-- Repair customer and form-submission database compatibility.
-- Replace the customer creation RPC with canonical locations.type usage
-- and text-safe whitespace checks (PostgreSQL-compatible).

CREATE OR REPLACE FUNCTION public.rpc_create_customer_with_location(
  p_customer_type VARCHAR,
  p_contact_name VARCHAR,
  p_phone VARCHAR,
  p_address TEXT,
  p_business_name VARCHAR DEFAULT NULL,
  p_email VARCHAR DEFAULT NULL,
  p_delivery_instructions TEXT DEFAULT NULL,
  p_gstin VARCHAR DEFAULT NULL,
  p_credit_limit NUMERIC DEFAULT 0,
  p_max_jar_limit INTEGER DEFAULT 5,
  p_payment_terms_days INTEGER DEFAULT 0,
  p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id UUID;
  v_location_id UUID;
  v_customer_id UUID;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Access denied: unauthenticated caller.';
  END IF;

  IF NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Access denied: caller does not have an active profile.';
  END IF;

  IF NOT (
    public.get_user_role() = 'owner'
    OR COALESCE((public.get_staff_permissions()->>'can_manage_customers')::boolean, false)
  ) THEN
    RAISE EXCEPTION 'Access denied: caller does not have customer management authority.';
  END IF;

  IF p_customer_type NOT IN ('B2C', 'B2B') THEN
    RAISE EXCEPTION 'Invalid customer type.';
  END IF;

  IF p_contact_name IS NULL OR pg_catalog.btrim(p_contact_name::text) = '' THEN
    RAISE EXCEPTION 'Contact name is required.';
  END IF;

  IF p_phone IS NULL OR pg_catalog.btrim(p_phone::text) = '' THEN
    RAISE EXCEPTION 'Phone number is required.';
  END IF;

  IF p_address IS NULL OR pg_catalog.btrim(p_address) = '' THEN
    RAISE EXCEPTION 'Address is required.';
  END IF;

  INSERT INTO public.locations (name, type, address, is_active)
  VALUES (
    COALESCE(pg_catalog.nullif(pg_catalog.btrim(p_business_name::text), ''), pg_catalog.btrim(p_contact_name::text)),
    'CUSTOMER',
    pg_catalog.btrim(p_address),
    true
  )
  RETURNING id INTO v_location_id;

  INSERT INTO public.customers (
    location_id, customer_type, business_name, contact_name, phone, email,
    address, delivery_instructions, gstin, credit_limit, max_jar_limit,
    payment_terms_days, current_balance, total_full_jars_holding,
    total_empty_jars_holding, total_damaged_jars_holding,
    total_deposit_held, notes, is_active
  ) VALUES (
    v_location_id,
    p_customer_type,
    pg_catalog.nullif(pg_catalog.btrim(p_business_name::text), ''),
    pg_catalog.btrim(p_contact_name::text),
    pg_catalog.btrim(p_phone::text),
    pg_catalog.nullif(pg_catalog.lower(pg_catalog.btrim(p_email::text)), ''),
    pg_catalog.btrim(p_address),
    pg_catalog.nullif(pg_catalog.btrim(p_delivery_instructions), ''),
    pg_catalog.nullif(pg_catalog.upper(pg_catalog.btrim(p_gstin::text)), ''),
    COALESCE(p_credit_limit, 0),
    COALESCE(p_max_jar_limit, 5),
    COALESCE(p_payment_terms_days, 0),
    0,
    0,
    0,
    0,
    0,
    pg_catalog.nullif(pg_catalog.btrim(p_notes), ''),
    true
  )
  RETURNING id INTO v_customer_id;

  RETURN v_customer_id;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_create_customer_with_location(VARCHAR, VARCHAR, VARCHAR, TEXT, VARCHAR, VARCHAR, TEXT, VARCHAR, NUMERIC, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_create_customer_with_location(VARCHAR, VARCHAR, VARCHAR, TEXT, VARCHAR, VARCHAR, TEXT, VARCHAR, NUMERIC, INTEGER, INTEGER, TEXT) TO authenticated, service_role;

-- Query indexes for fast page switching and form dropdown loading.
CREATE INDEX IF NOT EXISTS idx_customers_active_phone_name ON public.customers(is_active, phone, contact_name);
CREATE INDEX IF NOT EXISTS idx_customers_location_id ON public.customers(location_id);
CREATE INDEX IF NOT EXISTS idx_suppliers_active_name ON public.suppliers(is_active, name);
CREATE INDEX IF NOT EXISTS idx_products_active_category_name ON public.products(is_active, category, name);
CREATE INDEX IF NOT EXISTS idx_orders_created_status ON public.orders(created_at DESC, status);
CREATE INDEX IF NOT EXISTS idx_orders_customer_created ON public.orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_delivery_date ON public.orders(delivery_date);
CREATE INDEX IF NOT EXISTS idx_purchases_created_status ON public.purchases(created_at DESC, status);
CREATE INDEX IF NOT EXISTS idx_purchases_supplier ON public.purchases(supplier_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_warehouse_product ON public.inventory_balances(warehouse_id, product_id);
CREATE INDEX IF NOT EXISTS idx_delivery_stops_staff_status ON public.delivery_stops(assigned_staff_id, status);
CREATE INDEX IF NOT EXISTS idx_delivery_stops_order ON public.delivery_stops(order_id);
CREATE INDEX IF NOT EXISTS idx_expenses_date_category ON public.expenses(expense_date DESC, category);
CREATE INDEX IF NOT EXISTS idx_profiles_role_active ON public.profiles(role, is_active);

ANALYZE public.customers;
ANALYZE public.suppliers;
ANALYZE public.products;
ANALYZE public.orders;
ANALYZE public.purchases;
ANALYZE public.inventory_balances;
ANALYZE public.delivery_stops;
ANALYZE public.expenses;
ANALYZE public.profiles;
