-- Restore the Auth-to-profile trigger and reconcile existing owner accounts.
-- This migration is safe to run repeatedly.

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
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE role = 'owner'
  ) INTO v_has_owner;

  v_role := COALESCE(
    NEW.raw_user_meta_data->>'role',
    CASE WHEN NOT v_has_owner THEN 'owner' ELSE 'staff' END
  );

  IF v_role NOT IN ('owner', 'staff') THEN
    v_role := CASE WHEN NOT v_has_owner THEN 'owner' ELSE 'staff' END;
  END IF;

  v_full_name := COALESCE(
    NULLIF(NEW.raw_user_meta_data->>'full_name', ''),
    NEW.email,
    'AquaTrack User'
  );

  v_phone := COALESCE(
    NULLIF(NEW.raw_user_meta_data->>'phone', ''),
    '9999999999'
  );

  INSERT INTO public.profiles (
    id,
    full_name,
    phone,
    role,
    is_active,
    can_pos,
    can_warehouse,
    can_manage_customers,
    can_manage_orders,
    can_deliveries,
    can_manage_suppliers,
    can_manage_expenses,
    can_manage_salaries,
    salary_amount,
    salary_type
  ) VALUES (
    NEW.id,
    v_full_name,
    v_phone,
    v_role,
    true,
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
    role = CASE
      WHEN public.profiles.role = 'owner' THEN 'owner'
      ELSE EXCLUDED.role
    END,
    is_active = true,
    updated_at = pg_catalog.now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Reconcile users that already exist but have no profile row.
-- Preserve exactly one owner: select the earliest owner-marked Auth user.
DO $$
DECLARE
  v_owner_id UUID;
BEGIN
  SELECT u.id
  INTO v_owner_id
  FROM auth.users u
  WHERE COALESCE(u.raw_user_meta_data->>'role', u.raw_app_meta_data->>'role') = 'owner'
  ORDER BY u.created_at ASC
  LIMIT 1;

  IF v_owner_id IS NOT NULL THEN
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
      role = 'owner', is_active = true, updated_at = pg_catalog.now();
  END IF;
END;
$$;
