-- Replace Transport with Petty Delivery so the 3 staff work categories are:
-- 1. Jar Delivery (delivery_count / delivery_rate)
-- 2. Petty Delivery (petty_delivery_count / petty_delivery_rate)
-- 3. Refilling (refilling_count / refilling_rate)

ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS default_petty_delivery_rate numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (default_petty_delivery_rate >= 0);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS petty_delivery_rate numeric(10,2) DEFAULT NULL CHECK (petty_delivery_rate IS NULL OR petty_delivery_rate >= 0);

ALTER TABLE public.staff_work_logs
  ADD COLUMN IF NOT EXISTS petty_delivery_count integer NOT NULL DEFAULT 0 CHECK (petty_delivery_count >= 0);

NOTIFY pgrst, 'reload schema';
