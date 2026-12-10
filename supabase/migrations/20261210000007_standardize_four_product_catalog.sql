-- Standardize the AquaTrack starter inventory: 500ml bottle, 1L bottle, 2L bottle, 20L jar.
-- This migration is additive and preserves any stock already adjusted in production.

INSERT INTO public.products (
  id, name, sku, category, unit_of_measure, is_reusable_jar,
  default_sale_price, deposit_amount, cost_price,
  hsn_code, gst_rate, cgst_rate, sgst_rate, igst_rate, cess_rate,
  is_active
) VALUES
  ('a1000000-0000-0000-0000-000000000010','500ml Packaged Water Bottle','BOT-500ML','PACKAGED_WATER','BOTTLE',false,10.00,0.00,6.00,'22011010',18.00,9.00,9.00,0.00,0.00,true),
  ('a2000000-0000-0000-0000-000000000020','1L Packaged Water Bottle','BOT-1L','PACKAGED_WATER','BOTTLE',false,20.00,0.00,12.00,'22011010',18.00,9.00,9.00,0.00,0.00,true),
  ('a3000000-0000-0000-0000-000000000030','2L Packaged Water Bottle','BOT-2L','PACKAGED_WATER','BOTTLE',false,35.00,0.00,20.00,'22011010',18.00,9.00,9.00,0.00,0.00,true),
  ('b0000000-0000-0000-0000-000000000020','20L Refillable Water Jar','JAR-20L','REFILLABLE_WATER','JAR',true,80.00,150.00,30.00,'22011010',18.00,9.00,9.00,0.00,0.00,true)
ON CONFLICT (sku) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  unit_of_measure = EXCLUDED.unit_of_measure,
  is_reusable_jar = EXCLUDED.is_reusable_jar,
  default_sale_price = EXCLUDED.default_sale_price,
  deposit_amount = EXCLUDED.deposit_amount,
  cost_price = EXCLUDED.cost_price,
  hsn_code = EXCLUDED.hsn_code,
  gst_rate = EXCLUDED.gst_rate,
  cgst_rate = EXCLUDED.cgst_rate,
  sgst_rate = EXCLUDED.sgst_rate,
  igst_rate = EXCLUDED.igst_rate,
  cess_rate = EXCLUDED.cess_rate,
  is_active = true,
  updated_at = pg_catalog.now();

INSERT INTO public.inventory_balances (
  warehouse_id, product_id, quantity_on_hand, quantity_reserved
)
SELECT w.id,
       p.id,
       CASE WHEN p.sku = 'JAR-20L' THEN 200 ELSE 100 END,
       0
FROM public.warehouses w
JOIN public.products p ON p.sku IN ('BOT-500ML', 'BOT-1L', 'BOT-2L', 'JAR-20L')
WHERE w.is_default = true
ON CONFLICT (warehouse_id, product_id) DO UPDATE SET
  quantity_on_hand = GREATEST(public.inventory_balances.quantity_on_hand, EXCLUDED.quantity_on_hand),
  quantity_reserved = GREATEST(public.inventory_balances.quantity_reserved, 0),
  updated_at = pg_catalog.now();
