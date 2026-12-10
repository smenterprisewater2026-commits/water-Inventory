-- Restore normal Supabase authenticated-role grants.
-- RLS policies remain the authorization boundary.
-- This fixes browser reads and direct form fallback inserts that were denied
-- despite valid owner/staff profiles.

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated',
      r.tablename
    );
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role',
      r.tablename
    );
  END LOOP;

  FOR r IN
    SELECT sequencename
    FROM pg_sequences
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public.%I TO authenticated', r.sequencename);
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public.%I TO service_role', r.sequencename);
  END LOOP;
END;
$$;

GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;

-- Ensure the application RPC layer is executable.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid, pg_get_function_identity_arguments(p.oid) args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname LIKE 'rpc_%'
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%I(%s) TO authenticated, service_role',
      (SELECT proname FROM pg_proc WHERE oid = r.oid), r.args);
  END LOOP;
END;
$$;

ANALYZE;
