-- Piece-rate staff work logging & automatic payroll calculation schema

-- 1. Global default piece rates on business_settings
ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS default_delivery_rate numeric(10,2) NOT NULL DEFAULT 5.00 CHECK (default_delivery_rate >= 0),
  ADD COLUMN IF NOT EXISTS default_refilling_rate numeric(10,2) NOT NULL DEFAULT 10.00 CHECK (default_refilling_rate >= 0),
  ADD COLUMN IF NOT EXISTS default_transport_rate numeric(10,2) NOT NULL DEFAULT 12.00 CHECK (default_transport_rate >= 0);

-- 2. Optional per-staff rate overrides on profiles (NULL = use global default)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS delivery_rate numeric(10,2) DEFAULT NULL CHECK (delivery_rate IS NULL OR delivery_rate >= 0),
  ADD COLUMN IF NOT EXISTS refilling_rate numeric(10,2) DEFAULT NULL CHECK (refilling_rate IS NULL OR refilling_rate >= 0),
  ADD COLUMN IF NOT EXISTS transport_rate numeric(10,2) DEFAULT NULL CHECK (transport_rate IS NULL OR transport_rate >= 0);

-- 3. Daily staff work log table (one row per staff per date)
CREATE TABLE IF NOT EXISTS public.staff_work_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  work_date date NOT NULL DEFAULT CURRENT_DATE,
  delivery_count integer NOT NULL DEFAULT 0 CHECK (delivery_count >= 0),
  refilling_count integer NOT NULL DEFAULT 0 CHECK (refilling_count >= 0),
  transport_count integer NOT NULL DEFAULT 0 CHECK (transport_count >= 0),
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_staff_work_logs_staff_date UNIQUE (staff_id, work_date)
);

CREATE INDEX IF NOT EXISTS idx_staff_work_logs_date ON public.staff_work_logs (work_date DESC);
CREATE INDEX IF NOT EXISTS idx_staff_work_logs_staff_date ON public.staff_work_logs (staff_id, work_date DESC);

-- Enable RLS
ALTER TABLE public.staff_work_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS staff_work_logs_owner_all ON public.staff_work_logs;
CREATE POLICY staff_work_logs_owner_all
  ON public.staff_work_logs
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'owner'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'owner'
    )
  );

DROP POLICY IF EXISTS staff_work_logs_self_select ON public.staff_work_logs;
CREATE POLICY staff_work_logs_self_select
  ON public.staff_work_logs
  FOR SELECT
  TO authenticated
  USING (staff_id = auth.uid());

DROP POLICY IF EXISTS staff_work_logs_self_insert ON public.staff_work_logs;
CREATE POLICY staff_work_logs_self_insert
  ON public.staff_work_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (staff_id = auth.uid());

DROP POLICY IF EXISTS staff_work_logs_self_update ON public.staff_work_logs;
CREATE POLICY staff_work_logs_self_update
  ON public.staff_work_logs
  FOR UPDATE
  TO authenticated
  USING (staff_id = auth.uid())
  WITH CHECK (staff_id = auth.uid());

-- updated_at trigger
DROP TRIGGER IF EXISTS trg_staff_work_logs_updated_at ON public.staff_work_logs;
CREATE TRIGGER trg_staff_work_logs_updated_at
  BEFORE UPDATE ON public.staff_work_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Audit trail trigger
DROP TRIGGER IF EXISTS trg_audit_staff_work_logs ON public.staff_work_logs;
CREATE TRIGGER trg_audit_staff_work_logs
  AFTER INSERT OR UPDATE OR DELETE ON public.staff_work_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_capture_audit_log();

NOTIFY pgrst, 'reload schema';
