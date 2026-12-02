CREATE TABLE IF NOT EXISTS public.event_attendance_receipts (
  event_id int NOT NULL DEFAULT NULLIF(current_setting('app.event_id',true),'')::int,
  request_key text NOT NULL, request_hash text NOT NULL, actor text NOT NULL,
  attendance_id int NOT NULL, response jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(event_id,request_key),
  FOREIGN KEY(event_id,attendance_id) REFERENCES public.event_attendance(event_id,id) ON DELETE CASCADE
);
ALTER TABLE public.event_attendance_receipts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS event_isolation ON public.event_attendance_receipts;
CREATE POLICY event_isolation ON public.event_attendance_receipts TO bimtek_app
  USING(event_id=NULLIF(current_setting('app.event_id',true),'')::int)
  WITH CHECK(event_id=NULLIF(current_setting('app.event_id',true),'')::int);
REVOKE ALL ON public.event_attendance_receipts FROM PUBLIC;
GRANT SELECT,INSERT ON public.event_attendance_receipts TO bimtek_app;
