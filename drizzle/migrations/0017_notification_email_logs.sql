-- Migration 0017: Track admin one-click email broadcasts for specific notifications
-- Run once in Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.notification_email_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL REFERENCES public.user_notifications(id) ON DELETE CASCADE,
  subject text NOT NULL,
  provider text NOT NULL DEFAULT 'smtp',
  total_recipients integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'completed'
    CHECK (status IN ('completed', 'partial', 'failed')),
  error_summary text NULL,
  sent_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notification_email_logs_notification_created
  ON public.notification_email_logs (notification_id, created_at DESC);

ALTER TABLE public.notification_email_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage notification email logs" ON public.notification_email_logs;
CREATE POLICY "Admins manage notification email logs"
  ON public.notification_email_logs
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

GRANT SELECT, INSERT, DELETE ON public.notification_email_logs TO authenticated;
GRANT ALL ON public.notification_email_logs TO service_role;

NOTIFY pgrst, 'reload schema';
