-- ==============================================================================
-- Migration: 20261219000003_optional_customer_fields.sql
-- Description: Make customer contact_name, phone, and address optional when
--              creating a customer.
-- ==============================================================================

ALTER TABLE public.customers
  ALTER COLUMN phone DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.rpc_create_customer_with_location(
  p_customer_type character varying,
  p_contact_name character varying,
  p_phone character varying,
  p_address text,
  p_business_name character varying DEFAULT NULL::character varying,
  p_email character varying DEFAULT NULL::character varying,
  p_delivery_instructions text DEFAULT NULL::text,
  p_gstin character varying DEFAULT NULL::character varying,
  p_credit_limit numeric DEFAULT 0,
  p_max_jar_limit integer DEFAULT 5,
  p_payment_terms_days integer DEFAULT 0,
  p_notes text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller_id UUID;
  v_location_id UUID;
  v_customer_id UUID;
  v_contact_name TEXT;
  v_phone TEXT;
  v_address TEXT;
  v_business_name TEXT;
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

  v_business_name := NULLIF(pg_catalog.btrim(COALESCE(p_business_name::text, '')), '');
  v_contact_name := pg_catalog.btrim(COALESCE(p_contact_name::text, ''));
  v_phone := NULLIF(pg_catalog.btrim(COALESCE(p_phone::text, '')), '');
  v_address := pg_catalog.btrim(COALESCE(p_address, ''));

  INSERT INTO public.locations (name, type, address, is_active)
  VALUES (
    COALESCE(v_business_name, NULLIF(v_contact_name, ''), 'Customer'),
    'CUSTOMER',
    v_address,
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
    v_business_name,
    v_contact_name,
    v_phone,
    NULLIF(pg_catalog.lower(pg_catalog.btrim(p_email::text)), ''),
    v_address,
    NULLIF(pg_catalog.btrim(p_delivery_instructions), ''),
    NULLIF(pg_catalog.upper(pg_catalog.btrim(p_gstin::text)), ''),
    COALESCE(p_credit_limit, 0),
    COALESCE(p_max_jar_limit, 5),
    COALESCE(p_payment_terms_days, 0),
    0,
    0,
    0,
    0,
    0,
    NULLIF(pg_catalog.btrim(p_notes), ''),
    true
  )
  RETURNING id INTO v_customer_id;

  RETURN v_customer_id;
END;
$function$;
