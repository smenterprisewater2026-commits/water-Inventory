-- Add Empty Jar tracking bucket to inventory_balances for 20L local jar
ALTER TABLE public.inventory_balances
  ADD COLUMN IF NOT EXISTS empty_quantity integer NOT NULL DEFAULT 0
  CHECK (empty_quantity >= 0);

-- Track ONLY 20ltr local jar as a reusable jar; treat 20 Ltr Bisleri as normal bottle stock
UPDATE public.products
SET is_reusable_jar = false,
    unit_of_measure = 'BOTTLE'
WHERE id = '063b1703-bdbe-4865-a000-f34812b12b5e';

UPDATE public.products
SET is_reusable_jar = true,
    unit_of_measure = 'JAR'
WHERE id = '85d32cbd-7f5a-4ae9-9cb7-7ac2bb8b73e3';

NOTIFY pgrst, 'reload schema';
