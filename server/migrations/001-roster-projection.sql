-- Additive, unified storage only. Execute with the staging migration runner.
LOCK TABLE public.event_assignment_roster IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE IF NOT EXISTS public.event_lo_assignments (
  event_id int NOT NULL, roster_id int NOT NULL DEFAULT 1,
  account_id text NOT NULL, ordinal bigint NOT NULL,
  venue_id int, code text, name text, position text, npsn text,
  code_key text, name_key text, position_key text, school_ids text[], entry jsonb NOT NULL,
  PRIMARY KEY(event_id,account_id,ordinal),
  FOREIGN KEY(event_id,roster_id) REFERENCES public.event_assignment_roster(event_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS public.event_schools (
  event_id int NOT NULL, roster_id int NOT NULL DEFAULT 1, ordinal bigint NOT NULL,
  npsn text, name text, venue text, lo text, facilitator text, entry jsonb NOT NULL,
  PRIMARY KEY(event_id,ordinal),
  FOREIGN KEY(event_id,roster_id) REFERENCES public.event_assignment_roster(event_id,id) ON DELETE CASCADE
);
ALTER TABLE public.event_lo_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_schools ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS event_isolation ON public.event_lo_assignments;
CREATE POLICY event_isolation ON public.event_lo_assignments TO bimtek_app
  USING(event_id=NULLIF(current_setting('app.event_id',true),'')::int);
DROP POLICY IF EXISTS event_isolation ON public.event_schools;
CREATE POLICY event_isolation ON public.event_schools TO bimtek_app
  USING(event_id=NULLIF(current_setting('app.event_id',true),'')::int);
REVOKE ALL ON public.event_lo_assignments,public.event_schools FROM PUBLIC;
GRANT SELECT ON public.event_lo_assignments,public.event_schools TO bimtek_app;

CREATE OR REPLACE FUNCTION public.refresh_roster_projection(selected_event int, source jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  DELETE FROM public.event_lo_assignments WHERE event_id=selected_event;
  DELETE FROM public.event_schools WHERE event_id=selected_event;
  INSERT INTO public.event_lo_assignments(event_id,account_id,ordinal,venue_id,code,name,position,npsn,
    code_key,name_key,position_key,school_ids,entry)
  SELECT selected_event,a.key,m.ordinal,(m.entry->>'venue_id')::int,m.entry->>'code',m.entry->>'name',
    m.entry->>'position',m.entry->>'npsn',lower(m.entry->>'code'),
    regexp_replace(lower(m.entry->>'name'),'[^[:alnum:]]','','g'),lower(trim(m.entry->>'position')),
    string_to_array(replace(m.entry->>'npsn',' ',''),';'),m.entry
  FROM jsonb_each(COALESCE(source->'attendance_assignments','{}'::jsonb)) a
  CROSS JOIN LATERAL jsonb_array_elements(a.value) WITH ORDINALITY m(entry,ordinal);
  INSERT INTO public.event_schools(event_id,ordinal,npsn,name,venue,lo,facilitator,entry)
  SELECT selected_event,s.ordinal,s.entry->>'npsn',s.entry->>'name',s.entry->>'venue',s.entry->>'lo',
    s.entry->>'facilitator',s.entry
  FROM jsonb_array_elements(COALESCE(source->'schools','[]'::jsonb)) WITH ORDINALITY s(entry,ordinal);
END $$;
REVOKE ALL ON FUNCTION public.refresh_roster_projection(int,jsonb) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.roster_projection_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM public.refresh_roster_projection(NEW.event_id,NEW.data);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.roster_projection_trigger() FROM PUBLIC;
DROP TRIGGER IF EXISTS roster_projection_sync ON public.event_assignment_roster;
CREATE TRIGGER roster_projection_sync AFTER INSERT OR UPDATE OF data ON public.event_assignment_roster
  FOR EACH ROW EXECUTE FUNCTION public.roster_projection_trigger();
SELECT public.refresh_roster_projection(event_id,data) FROM public.event_assignment_roster WHERE id=1;

-- Preserve duplicates and source order: NPSN alone is not a unique school identity.
DO $$ BEGIN
  IF EXISTS (
    (SELECT r.event_id,a.key,m.ordinal,m.entry FROM public.event_assignment_roster r
       CROSS JOIN LATERAL jsonb_each(COALESCE(r.data->'attendance_assignments','{}'::jsonb)) a
       CROSS JOIN LATERAL jsonb_array_elements(a.value) WITH ORDINALITY m(entry,ordinal) WHERE r.id=1
     EXCEPT ALL SELECT event_id,account_id,ordinal,entry FROM public.event_lo_assignments)
    UNION ALL
    (SELECT event_id,account_id,ordinal,entry FROM public.event_lo_assignments EXCEPT ALL
     SELECT r.event_id,a.key,m.ordinal,m.entry FROM public.event_assignment_roster r
       CROSS JOIN LATERAL jsonb_each(COALESCE(r.data->'attendance_assignments','{}'::jsonb)) a
       CROSS JOIN LATERAL jsonb_array_elements(a.value) WITH ORDINALITY m(entry,ordinal) WHERE r.id=1)
  ) THEN RAISE EXCEPTION 'Assignment projection parity failed'; END IF;
  IF EXISTS (
    (SELECT r.event_id,s.ordinal,s.entry FROM public.event_assignment_roster r
       CROSS JOIN LATERAL jsonb_array_elements(COALESCE(r.data->'schools','[]'::jsonb)) WITH ORDINALITY s(entry,ordinal) WHERE r.id=1
     EXCEPT ALL SELECT event_id,ordinal,entry FROM public.event_schools)
    UNION ALL
    (SELECT event_id,ordinal,entry FROM public.event_schools EXCEPT ALL
     SELECT r.event_id,s.ordinal,s.entry FROM public.event_assignment_roster r
       CROSS JOIN LATERAL jsonb_array_elements(COALESCE(r.data->'schools','[]'::jsonb)) WITH ORDINALITY s(entry,ordinal) WHERE r.id=1)
  ) THEN RAISE EXCEPTION 'School projection parity failed'; END IF;
END $$;
