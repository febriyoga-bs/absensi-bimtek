-- Existing event/person/session uniqueness and venue indexes are retained.
-- New lookup shapes found missing in the checked-in unified migration.
-- Regular CREATE INDEX runs inside the staging runner's transaction; schedule
-- a maintenance window and inspect real plans before adopting on large data.
CREATE INDEX IF NOT EXISTS event_lo_assignments_lookup_idx
  ON public.event_lo_assignments(event_id,venue_id,position_key,code_key,name_key);
CREATE INDEX IF NOT EXISTS event_schools_venue_npsn_idx
  ON public.event_schools(event_id,venue,npsn);
CREATE INDEX IF NOT EXISTS event_attempt_person_created_idx
  ON public.event_attempt_logs(event_id,person_id,created_at DESC);
CREATE INDEX IF NOT EXISTS event_attendance_person_location_idx
  ON public.event_attendance(event_id,person_id,created_at DESC)
  WHERE lat IS NOT NULL AND lng IS NOT NULL;
ANALYZE public.event_lo_assignments;
ANALYZE public.event_schools;
