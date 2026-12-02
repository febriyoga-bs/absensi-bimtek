# Scalability work log

Target: 100 simultaneous LO and 5,000 participant check-ins over 60–300 seconds. These are acceptance targets, not verified capacity. Use a staging copy of `bimtek_4` for comparisons, including after cutover to `public.event_*` with `event_id=4`.

## Baseline evidence

The supplied earlier audit reported 3,944,138 bytes across roster JSON values, including participants 1,954,215 bytes, attendance assignments 632,168 bytes and schools 576,363 bytes. This is historical user-provided evidence, not a measurement of this branch, PostgreSQL wire traffic or billing. Re-run `server/scripts/egress-audit.sql` on staging. Capture a consistent usage window and requests per LO; include storage traffic separately.

`PERF_LOG_ENABLED=true` emits per-request duration, status, route template, response Content-Length and query count/duration for queries through `q`. `PERF_RESULT_BYTES=true` additionally estimates serialized query-result bytes; use only for a bounded audit window because serialization costs CPU. Explicit client transactions and raw metadata queries are currently outside these query counters. No names, SQL parameters, request bodies or photo URLs are recorded. Inspect provider egress counters separately.

## Validation status

The initial unified-schema checks passed 12 tests before optimization. Subsequent local test execution is blocked by Windows EPERM resolving the workspace parent, and the session's approval policy rejected execution with additional permissions. Added tests are pending execution; static checks do not substitute for tests. No staging database, staging URL, Redis service or R2 staging bucket has been used. No production database changes, deployment or load tests have been performed.

## Rollout gates

1. Run all automated tests and the frontend build in an environment with workspace execution access.
2. Verify unified schema on a restored staging copy, including SPAB and representatives.
3. Measure response and database result sizes for authenticated LO workflows.
4. Enable optional features only after their documented staging checks pass.
5. Run guarded load tests, reconcile database counts and storage evidence, and record p50/p95/p99 and error rates before assessing target capacity.
