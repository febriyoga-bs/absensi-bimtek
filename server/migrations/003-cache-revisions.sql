CREATE TABLE IF NOT EXISTS public.event_cache_versions (
  event_id int PRIMARY KEY REFERENCES public.bimtek_events(id), revision bigint NOT NULL DEFAULT 1
);
ALTER TABLE public.event_cache_versions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS event_isolation ON public.event_cache_versions;
CREATE POLICY event_isolation ON public.event_cache_versions TO bimtek_app
  USING(event_id=NULLIF(current_setting('app.event_id',true),'')::int);
REVOKE ALL ON public.event_cache_versions FROM PUBLIC;
GRANT SELECT ON public.event_cache_versions TO bimtek_app;
CREATE OR REPLACE FUNCTION public.bump_roster_cache_revision()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  INSERT INTO public.event_cache_versions(event_id,revision) VALUES(COALESCE(NEW.event_id,OLD.event_id),1)
  ON CONFLICT(event_id) DO UPDATE SET revision=public.event_cache_versions.revision+1;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.bump_roster_cache_revision() FROM PUBLIC;
DROP TRIGGER IF EXISTS roster_cache_revision ON public.event_assignment_roster;
CREATE TRIGGER roster_cache_revision AFTER INSERT OR UPDATE OR DELETE ON public.event_assignment_roster
  FOR EACH ROW EXECUTE FUNCTION public.bump_roster_cache_revision();
INSERT INTO public.event_cache_versions(event_id) SELECT id FROM public.bimtek_events ON CONFLICT DO NOTHING;
-- Attendance deliberately does NOT update this row: avoid an event-wide write lock.
