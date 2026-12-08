-- Migration 0012: Account deletion requests table & RLS policies
CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  user_email text,
  user_name text,
  reason text NOT NULL CHECK (length(btrim(reason)) >= 2 AND length(reason) <= 120),
  details text NOT NULL CHECK (length(btrim(details)) >= 5 AND length(details) <= 1500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'deleted', 'rejected', 'cancelled')),
  admin_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  processed_by uuid
);

CREATE INDEX IF NOT EXISTS idx_account_deletion_requests_user_id
  ON public.account_deletion_requests (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_account_deletion_requests_status
  ON public.account_deletion_requests (status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_account_deletion_requests_one_pending_per_user
  ON public.account_deletion_requests (user_id)
  WHERE status = 'pending';

GRANT SELECT, INSERT, UPDATE, DELETE ON public.account_deletion_requests TO authenticated;
GRANT ALL ON public.account_deletion_requests TO service_role;

ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own deletion requests" ON public.account_deletion_requests;
CREATE POLICY "Users can view own deletion requests"
  ON public.account_deletion_requests
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can submit own deletion request" ON public.account_deletion_requests;
CREATE POLICY "Users can submit own deletion request"
  ON public.account_deletion_requests
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'pending');

DROP POLICY IF EXISTS "Users can cancel own pending deletion request" ON public.account_deletion_requests;
CREATE POLICY "Users can cancel own pending deletion request"
  ON public.account_deletion_requests
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND status = 'pending')
  WITH CHECK (user_id = auth.uid() AND status = 'cancelled');

DROP POLICY IF EXISTS "Admins manage all deletion requests" ON public.account_deletion_requests;
CREATE POLICY "Admins manage all deletion requests"
  ON public.account_deletion_requests
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
