-- AquaTrack: prevent self-service owner privilege escalation.
--
-- Bug: public.handle_new_user() trusted NEW.raw_user_meta_data->>'role', which any
-- client can set through supabase.auth.signUp({ options: { data: { role: 'owner' } } }).
-- A brand-new signup could therefore create an owner profile on a live database.
-- The register page also explicitly sent role: 'owner'.
--
-- Fix: role and permissions are derived server-side only. The first account ever
-- created bootstraps the owner; every later self-signup becomes a restricted staff
-- profile. Owner-created staff accounts receive their permissions from the
-- service-role profile upsert in createStaffAccount(), not from signup metadata.
--
-- Also mirrors the authoritative profile role into auth app_metadata (which clients
-- cannot edit) so middleware can gate owner routes without trusting user_metadata.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_has_owner BOOLEAN;
  v_role TEXT;
  v_full_name TEXT;
  v_phone TEXT;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'owner') INTO v_has_owner;

  -- Never trust client-supplied role metadata.
  v_role := CASE WHEN NOT v_has_owner THEN 'owner' ELSE 'staff' END;

  v_full_name := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), NEW.email, 'AquaTrack User');
  v_phone := COALESCE(NULLIF(NEW.raw_user_meta_data->>'phone', ''), '9999999999');

  INSERT INTO public.profiles (
    id, full_name, phone, email, login_pin, role, is_active,
    can_pos, can_warehouse, can_manage_customers, can_manage_orders,
    can_deliveries, can_manage_suppliers, can_manage_expenses,
    can_manage_salaries, salary_amount, salary_type
  ) VALUES (
    NEW.id, v_full_name, v_phone, NEW.email,
    NULLIF(NEW.raw_user_meta_data->>'login_pin', ''), v_role, true,
    v_role = 'owner',
    v_role = 'owner',
    v_role = 'owner',
    true,
    true,
    v_role = 'owner',
    v_role = 'owner',
    v_role = 'owner',
    0,
    'MONTHLY'
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    phone = EXCLUDED.phone,
    email = EXCLUDED.email,
    login_pin = COALESCE(EXCLUDED.login_pin, public.profiles.login_pin),
    role = CASE WHEN public.profiles.role = 'owner' THEN 'owner' ELSE EXCLUDED.role END,
    is_active = true,
    updated_at = pg_catalog.now();

  RETURN NEW;
END;
$function$;

-- Mirror profile roles into app_metadata (service-role controlled) so route
-- middleware can authorize without trusting user-editable metadata.
UPDATE auth.users u
SET raw_app_meta_data = COALESCE(u.raw_app_meta_data, '{}'::jsonb)
  || jsonb_build_object('role', p.role)
FROM public.profiles p
WHERE p.id = u.id
  AND COALESCE(u.raw_app_meta_data->>'role', '') IS DISTINCT FROM p.role;

NOTIFY pgrst, 'reload schema';
