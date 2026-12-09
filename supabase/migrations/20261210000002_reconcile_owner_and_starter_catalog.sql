-- Reconcile exactly one owner profile for existing Auth users.
-- This repairs installations where multiple signup attempts created Auth users
-- but no profile trigger was present.

DO $$
DECLARE
  v_owner_id UUID;
BEGIN
  SELECT u.id
  INTO v_owner_id
  FROM auth.users u
  WHERE COALESCE(u.raw_user_meta_data->>'role', u.raw_app_meta_data->>'role') = 'owner'
  ORDER BY COALESCE(u.last_sign_in_at, u.created_at) DESC, u.created_at DESC
  LIMIT 1;

  IF v_owner_id IS NOT NULL THEN
    DELETE FROM public.profiles WHERE role = 'owner' AND id <> v_owner_id;

    INSERT INTO public.profiles (
      id, full_name, phone, role, is_active,
      can_pos, can_warehouse, can_manage_customers, can_manage_orders,
      can_deliveries, can_manage_suppliers, can_manage_expenses,
      can_manage_salaries, salary_amount, salary_type
    )
    SELECT
      u.id,
      COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), u.email, 'AquaTrack Owner'),
      COALESCE(NULLIF(u.raw_user_meta_data->>'phone', ''), '9999999999'),
      'owner', true, true, true, true, true, true, true, true, true, 0, 'MONTHLY'
    FROM auth.users u
    WHERE u.id = v_owner_id
    ON CONFLICT (id) DO UPDATE SET
      role = 'owner',
      full_name = EXCLUDED.full_name,
      phone = EXCLUDED.phone,
      is_active = true,
      can_pos = true,
      can_warehouse = true,
      can_manage_customers = true,
      can_manage_orders = true,
      can_deliveries = true,
      can_manage_suppliers = true,
      can_manage_expenses = true,
      can_manage_salaries = true,
      updated_at = pg_catalog.now();
  END IF;
END;
$$;

-- Standard starter catalog: 500ml, 1L, 2L, and reusable 20L jar.
INSERT INTO public.products (
  id, name, sku, category, is_reusable_jar, default_sale_price, cost_price,
  hsn_code, gst_rate, cgst_rate, sgst_rate, igst_rate, is_active
) VALUES
  ('a1000000-0000-0000-0000-000000000010','500ml Packaged Water Bottle','BOT-500ML','PACKAGED_WATER',false,10.00,6.00,'22011010',18.00,9.00,9.00,0.00,true),
  ('a2000000-0000-0000-0000-000000000020','1L Packaged Water Bottle','BOT-1L','PACKAGED_WATER',false,20.00,12.00,'22011010',18.00,9.00,9.00,0.00,true),
  ('a3000000-0000-0000-0000-000000000030','2L Packaged Water Bottle','BOT-2L','PACKAGED_WATER',false,35.00,20.00,'22011010',18.00,9.00,9.00,0.00,true),
  ('b0000000-0000-0000-0000-000000000020','20L Packaged Water Jar','JAR-20L','REFILLABLE_WATER',true,80.00,30.00,'22011010',18.00,9.00,9.00,0.00,true)
ON CONFLICT (sku) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  is_reusable_jar = EXCLUDED.is_reusable_jar,
  default_sale_price = EXCLUDED.default_sale_price,
  cost_price = EXCLUDED.cost_price,
  hsn_code = EXCLUDED.hsn_code,
  gst_rate = EXCLUDED.gst_rate,
  cgst_rate = EXCLUDED.cgst_rate,
  sgst_rate = EXCLUDED.sgst_rate,
  igst_rate = EXCLUDED.igst_rate,
  is_active = true;

-- Add all four products to central warehouse stock.
INSERT INTO public.inventory_balances (
  warehouse_id, product_id, quantity_on_hand, quantity_reserved
)
SELECT
  '4523e58e-9a30-47a5-a698-3181f182468e', p.id,
  CASE WHEN p.sku = 'JAR-20L' THEN 200 ELSE 100 END,
  0
FROM public.products p
WHERE p.sku IN ('BOT-500ML', 'BOT-1L', 'BOT-2L', 'JAR-20L')
ON CONFLICT (warehouse_id, product_id) DO UPDATE SET
  quantity_on_hand = GREATEST(public.inventory_balances.quantity_on_hand, EXCLUDED.quantity_on_hand),
  quantity_reserved = GREATEST(public.inventory_balances.quantity_reserved, 0);
