-- Staging only; replace the synthetic IDs with staging fixture IDs.
-- EXPLAIN without ANALYZE does not execute the data query.
BEGIN READ ONLY;
SET LOCAL ROLE bimtek_app;
SET LOCAL app.event_id='4';
SET LOCAL statement_timeout='20s';
EXPLAIN (COSTS,FORMAT JSON)
SELECT count(*) FROM public.event_attempt_logs
WHERE person_id=1 AND created_at>now()-interval '10 minutes';
EXPLAIN (COSTS,FORMAT JSON)
SELECT lat,lng,created_at FROM public.event_attendance
WHERE person_id=1 AND lat IS NOT NULL AND lng IS NOT NULL ORDER BY created_at DESC LIMIT 1;
EXPLAIN (COSTS,FORMAT JSON)
SELECT * FROM public.event_lo_assignments WHERE event_id=4 AND venue_id=1 AND position_key='bendahara';
ROLLBACK;
