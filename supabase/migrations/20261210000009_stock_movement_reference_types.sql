-- AquaTrack: allow manual stock adjustments recorded by rpc_adjust_inventory_stock.
--
-- Bug: public.rpc_adjust_inventory_stock() writes stock_movements.reference_type =
-- 'MANUAL_ADJUSTMENT', but the live CHECK constraint only permitted
-- ('PURCHASE','POS_SALE','ORDER','DELIVERY_STOP','AUDIT'). Every manual Add/Remove
-- Stock from the Inventory page therefore failed with:
--   new row for relation "stock_movements" violates check constraint
--   "stock_movements_reference_type_check"
--
-- This migration widens the constraint to include the values the application
-- actually writes. Additive and idempotent.

ALTER TABLE public.stock_movements
  DROP CONSTRAINT IF EXISTS stock_movements_reference_type_check;

ALTER TABLE public.stock_movements
  ADD CONSTRAINT stock_movements_reference_type_check
  CHECK (reference_type IN (
    'PURCHASE',
    'POS_SALE',
    'ORDER',
    'DELIVERY_STOP',
    'AUDIT',
    'MANUAL_ADJUSTMENT',
    'OPENING_STOCK'
  ));

-- Keep jar custody movements consistent with the app's jar reference types.
ALTER TABLE public.jar_custody_movements
  DROP CONSTRAINT IF EXISTS jar_custody_movements_reference_type_check;

ALTER TABLE public.jar_custody_movements
  ADD CONSTRAINT jar_custody_movements_reference_type_check
  CHECK (reference_type IN (
    'ORDER',
    'DELIVERY_STOP',
    'PURCHASE',
    'BATCH_WASH',
    'AUDIT',
    'MANUAL_ADJUSTMENT',
    'OPENING_STOCK'
  ));

-- Refresh PostgREST's schema cache so the API sees the updated constraint metadata.
NOTIFY pgrst, 'reload schema';
