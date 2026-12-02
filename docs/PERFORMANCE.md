# Scalability work log

Target: 100 simultaneous LO and 5,000 participant check-ins over 60–300 seconds. These are acceptance targets, not verified capacity. Use a staging copy of `bimtek_4` for comparisons, including after cutover to `public.event_*` with `event_id=4`.

## Baseline evidence

The supplied earlier audit reported 3,944,138 bytes across roster JSON values, including participants 1,954,215 bytes, attendance assignments 632,168 bytes and schools 576,363 bytes. This is historical user-provided evidence, not a measurement of this branch, PostgreSQL wire traffic or billing. Re-run `server/scripts/egress-audit.sql` on staging. Capture a consistent usage window and requests per LO; include storage traffic separately.

`PERF_LOG_ENABLED=true` emits per-request duration, status, event, role, route template, response Content-Length, pool waiting, query count/duration and cache outcomes. Queries through `q` and domain statements through scoped connections are counted; raw metadata queries and some transaction control statements are outside the counters. Failed queries do not contribute successful-result byte totals. `PERF_RESULT_BYTES=true` additionally estimates serialized query-result bytes; use only for a bounded audit window because serialization costs CPU. No names, SQL parameters, request bodies or photo URLs are recorded in performance events. Inspect provider egress counters separately.

## Validation status

The initial unified-schema checks passed 12 tests before optimization. Subsequent local test execution is blocked by Windows EPERM resolving the workspace parent, and the session's approval policy rejected execution with additional permissions. Added tests are pending execution; static checks do not substitute for tests. No staging database, staging URL, Redis service or R2 staging bucket has been used. No production database changes, deployment or load tests have been performed.

## Rollout gates

1. Run all automated tests and the frontend build in an environment with workspace execution access.
2. Verify unified schema on a restored staging copy, including SPAB and representatives.
3. Measure response and database result sizes for authenticated LO workflows.
4. Enable optional features only after their documented staging checks pass.
5. Run guarded load tests, reconcile database counts and storage evidence, and record p50/p95/p99 and error rates before assessing target capacity.

## Implemented changes and remaining validation

| Stage | Source changes | Validation still required |
|---|---|---|
| Unified schema | Existing migration verified for events 3, 4 and 5; 12 initial tests passed | Real staging backup/cutover and representative parity |
| Baseline | Request/query signals and read-only egress audit | Current bimtek_4 metrics and provider counters |
| Payload | SQL projection for own LO data; debounce and cancelled obsolete searches | Payload sizes and browser regression checks |
| Relational projection | Additive tables, backfill parity, transactional trigger and optional directory path | Full endpoint parity on real staging data |
| Queries/indexes | Precomputed mapping keys and additional lookup indexes | Full plan comparison and write cost |
| Shared cache | Optional roster/public cache, revision keys and refresh leases | Redis service, outage/lease tests and hit rate |
| Attendance | Optional atomic receipts and stable client retry payloads | Concurrent write/replay/rollback tests and staging reconciliation |
| Photo | Quality adjustment, scoped create-only PUT grants and private validation | Browser CORS, actual R2 overwrite rejection and photo quality |
| Load tests | Synthetic seed, k6 journeys and database verifier | k6 installation, staging execution and stored reports |
| Observability | Event/role metrics, request IDs, pool/cache signals, staging marker | Dashboard ingestion, alert validation and measurement window |
| Documentation | Architecture, PRD, database, developer, deployment, user, load, troubleshooting and rollback guides | Review against verified staging results |

No percent reduction, latency improvement, cache hit rate or verified concurrency is reported because those measurements have not been run. At 5,000 check-ins over 60–300 seconds, the arrival requirement is an estimated 83.3–16.7 check-ins/second. Request counts depend on precheck, direct upload and replay; see the load-test guide.

## Scope that remains intentionally unchanged

GET participant lists remain read-only and paginated. The frontend still refreshes the active 30-row page after a successful manual check-in to keep filtering, sorting, counts and note-edit permissions consistent. It does not implement a partial row update yet. Person-to-LO matching is not fully materialized, ranking/report/export paths still contain JSONB work, and shared cache currently covers roster metadata and public summaries rather than every proposed data class. These are remaining optimization opportunities, to be prioritized from measured profiles. Rate limiting remains per instance; a distributed abuse-control design has not been validated. The roadmap is prepared in source, but full acceptance is blocked on execution and staging access.
