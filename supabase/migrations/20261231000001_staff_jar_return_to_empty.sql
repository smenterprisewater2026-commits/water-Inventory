-- Route staff jar returns strictly into EMPTY stock (empty_quantity) of 20ltr local jar.
-- Refilling (Empty -> Filled) is the only step that moves jars into sellable quantity_on_hand.

CREATE OR REPLACE FUNCTION public.rpc_return_staff_jars_to_stock(
    p_staff_id uuid,
    p_quantity integer,
    p_notes text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_default_wh UUID;
    v_wh_location UUID;
    v_staff_loc UUID;
    v_reusable_jar_id UUID;
    v_caller_id UUID;
BEGIN
    IF p_quantity <= 0 THEN
        RAISE EXCEPTION 'Quantity must be greater than zero.';
    END IF;

    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        SELECT id INTO v_caller_id FROM public.profiles WHERE is_active = true ORDER BY (role = 'owner') DESC LIMIT 1;
    END IF;

    -- Get default warehouse and location
    SELECT id, location_id INTO v_default_wh, v_wh_location FROM public.warehouses WHERE is_default = true LIMIT 1;
    IF v_default_wh IS NULL THEN
        SELECT id, location_id INTO v_default_wh, v_wh_location FROM public.warehouses LIMIT 1;
    END IF;

    -- Get staff vehicle location
    SELECT id INTO v_staff_loc FROM public.locations WHERE type = 'VEHICLE' LIMIT 1;
    IF v_staff_loc IS NULL THEN
        v_staff_loc := v_wh_location;
    END IF;

    -- Strictly target 20ltr local jar (exclude Bisleri and deposit jar assets)
    SELECT id INTO v_reusable_jar_id
    FROM public.products
    WHERE is_active = true
      AND is_reusable_jar = true
      AND category <> 'EMPTY_JAR_ASSET'
      AND name NOT ILIKE '%bisleri%'
    ORDER BY name ASC
    LIMIT 1;

    -- Increase EMPTY jar balance (never filled quantity_on_hand until refilled)
    IF v_default_wh IS NOT NULL AND v_reusable_jar_id IS NOT NULL THEN
        INSERT INTO public.inventory_balances (warehouse_id, product_id, quantity_on_hand, empty_quantity, quantity_reserved)
        VALUES (v_default_wh, v_reusable_jar_id, 0, p_quantity, 0)
        ON CONFLICT (warehouse_id, product_id)
        DO UPDATE SET empty_quantity = COALESCE(inventory_balances.empty_quantity, 0) + p_quantity,
                      updated_at = pg_catalog.now();
    END IF;

    -- Record immutable jar custody movement
    IF v_reusable_jar_id IS NOT NULL AND v_wh_location IS NOT NULL AND v_staff_loc IS NOT NULL THEN
        INSERT INTO public.jar_custody_movements (
            product_id,
            source_location_id,
            destination_location_id,
            condition_from,
            condition_to,
            quantity,
            movement_type,
            reference_type,
            reference_id,
            notes,
            created_by
        ) VALUES (
            v_reusable_jar_id,
            v_staff_loc,
            v_wh_location,
            'EMPTY_CLEAN',
            'EMPTY_CLEAN',
            p_quantity,
            'VEHICLE_RETURN_TO_WAREHOUSE',
            'AUDIT',
            p_staff_id,
            COALESCE(p_notes, 'Staff returned empty 20L local jars to godown empty stock'),
            v_caller_id
        );
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'success', true,
        'returned_quantity', p_quantity,
        'message', 'Returned ' || p_quantity || ' jars to Empty 20L local jar stock. Refill them to add to Filled stock.'
    );
END;
$function$;
