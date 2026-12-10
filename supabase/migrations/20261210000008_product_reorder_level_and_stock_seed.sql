-- AquaTrack: per-product reorder thresholds + standardized four-product inventory seed.
-- Fixes inventory/dashboard queries that reference products.reorder_level, which was
-- missing from the live schema. Additive and idempotent; never overwrites existing stock.

-- 1. Reorder threshold used by inventory low-stock alerts and dashboard notifications.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS reorder_level INTEGER NOT NULL DEFAULT 50;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_reorder_level'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT chk_products_reorder_level CHECK (reorder_level >= 0);
  END IF;
END $$;

-- 2. Ensure the standard starter catalog exists (500ml, 1L, 2L bottles + 20L reusable jar).
INSERT INTO public.products (
  id, sku, name, category, unit_of_measure, is_reusable_jar,
  default_sale_price, deposit_amount, cost_price,
  hsn_code, gst_rate, cgst_rate, sgst_rate, igst_rate, cess_rate,
  reorder_level, is_active
) VALUES
  ('a1000000-0000-0000-0000-000000000010','BOT-500ML','500ml Packaged Water Bottle','PACKAGED_WATER','BOTTLE',false,10.00,0.00,6.00,'22011010',18.00,9.00,9.00,0.00,0.00,100,true),
  ('a2000000-0000-0000-0000-000000000020','BOT-1L','1L Packaged Water Bottle','PACKAGED_WATER','BOTTLE',false,20.00,0.00,12.00,'22011010',18.00,9.00,9.00,0.00,0.00,100,true),
  ('a3000000-0000-0000-0000-000000000030','BOT-2L','2L Packaged Water Bottle','PACKAGED_WATER','BOTTLE',false,35.00,0.00,20.00,'22011010',18.00,9.00,9.00,0.00,0.00,100,true),
  ('b0000000-0000-0000-0000-000000000020','JAR-20L','20L Refillable Water Jar','REFILLABLE_WATER','JAR',true,80.00,150.00,30.00,'22011010',18.00,9.00,9.00,0.00,0.00,50,true)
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
  reorder_level = EXCLUDED.reorder_level,
  is_active = true,
  updated_at = pg_catalog.now();

-- 3. Seed central-warehouse balances only when the product has no balance yet.
--    Existing production stock is preserved untouched.
INSERT INTO public.inventory_balances (
  warehouse_id, product_id, quantity_on_hand, quantity_reserved
)
SELECT w.id,
       p.id,
       CASE p.sku
         WHEN 'JAR-20L' THEN 200
         WHEN 'BOT-1L' THEN 200
         WHEN 'BOT-500ML' THEN 200
         ELSE 100
       END,
       0
FROM public.warehouses w
JOIN public.products p ON p.sku IN ('BOT-500ML', 'BOT-1L', 'BOT-2L', 'JAR-20L')
WHERE w.is_default = true
ON CONFLICT (warehouse_id, product_id) DO NOTHING;

-- 4. Record an opening-balance movement for seeded stock that has no ledger entries yet,
--    so every on-hand quantity is traceable in the immutable movement trail.
INSERT INTO public.stock_movements (
  product_id, source_location_id, destination_location_id,
  quantity, movement_type, reference_type, notes
)
SELECT ib.product_id,
       NULL,
       w.location_id,
       ib.quantity_on_hand,
       'ADJUSTMENT_IN',
       'AUDIT',
       'Opening stock balance (seed)'
FROM public.inventory_balances ib
JOIN public.products p ON p.id = ib.product_id
JOIN public.warehouses w ON w.id = ib.warehouse_id
WHERE w.is_default = true
  AND p.sku IN ('BOT-500ML', 'BOT-1L', 'BOT-2L', 'JAR-20L')
  AND ib.quantity_on_hand > 0
  AND NOT EXISTS (
    SELECT 1 FROM public.stock_movements sm
    WHERE sm.product_id = p.id
  );
