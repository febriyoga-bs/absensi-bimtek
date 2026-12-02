-- Read-only. Run on a staging snapshot of bimtek_4 before cutover.
-- JSON text bytes differ from compressed/wire/billed egress.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '20s';
SELECT key, octet_length(value::text) AS json_text_bytes
FROM bimtek_4.assignment_roster CROSS JOIN LATERAL jsonb_each(data)
WHERE id=1 ORDER BY json_text_bytes DESC;
SELECT schemaname, relname, seq_scan, idx_scan, n_live_tup
FROM pg_stat_user_tables WHERE schemaname IN ('public','bimtek_4','bimtek_5');
SELECT schemaname, tablename, indexname, indexdef FROM pg_indexes
WHERE schemaname IN ('public','bimtek_4','bimtek_5') ORDER BY schemaname,tablename,indexname;
ROLLBACK;
