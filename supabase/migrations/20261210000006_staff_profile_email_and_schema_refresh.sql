-- Add email/login metadata directly to staff profiles.
-- This removes PostgREST "email column of profiles does not exist" failures.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email VARCHAR(255);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS login_pin VARCHAR(6);

CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_email
  ON public.profiles(email)
  WHERE email IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_phone
  ON public.profiles(phone);

-- Keep profile email synchronized for staff and owner creation.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_has_owner BOOLEAN;
  v_role TEXT;
  v_full_name TEXT;
  v_phone TEXT;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'owner') INTO v_has_owner;

  v_role := COALESCE(
    NULLIF(NEW.raw_user_meta_data->>'role', ''),
    CASE WHEN NOT v_has_owner THEN 'owner' ELSE 'staff' END
  );

  IF v_role NOT IN ('owner', 'staff') THEN
    v_role := CASE WHEN NOT v_has_owner THEN 'owner' ELSE 'staff' END;
  END IF;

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
    COALESCE((NEW.raw_user_meta_data->>'can_pos')::boolean, v_role = 'owner'),
    COALESCE((NEW.raw_user_meta_data->>'can_warehouse')::boolean, v_role = 'owner'),
    COALESCE((NEW.raw_user_meta_data->>'can_manage_customers')::boolean, v_role = 'owner'),
    COALESCE((NEW.raw_user_meta_data->>'can_manage_orders')::boolean, true),
    COALESCE((NEW.raw_user_meta_data->>'can_deliveries')::boolean, true),
    COALESCE((NEW.raw_user_meta_data->>'can_manage_suppliers')::boolean, v_role = 'owner'),
    COALESCE((NEW.raw_user_meta_data->>'can_manage_expenses')::boolean, v_role = 'owner'),
    COALESCE((NEW.raw_user_meta_data->>'can_manage_salaries')::boolean, v_role = 'owner'),
    COALESCE((NEW.raw_user_meta_data->>'salary_amount')::numeric, 0),
    COALESCE(NEW.raw_user_meta_data->>'salary_type', 'MONTHLY')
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
$$;

-- Reconcile existing Auth users and staff/owner profiles.
UPDATE public.profiles p
SET email = u.email,
    updated_at = pg_catalog.now()
FROM auth.users u
WHERE p.id = u.id
  AND (p.email IS NULL OR p.email IS DISTINCT FROM u.email);

NOTIFY pgrst, 'reload schema';
ANALYZE public.profiles;
