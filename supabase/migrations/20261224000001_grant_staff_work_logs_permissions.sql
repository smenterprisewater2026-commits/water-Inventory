-- Grant table-level privileges to authenticated & service_role on staff_work_logs.
-- Row-Level Security (RLS) policies remain enabled and strictly enforce:
-- - Staff can only SELECT/INSERT/UPDATE their own work log rows.
-- - Owners can manage all staff work log rows.

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.staff_work_logs TO authenticated;
GRANT ALL ON TABLE public.staff_work_logs TO service_role;

NOTIFY pgrst, 'reload schema';
