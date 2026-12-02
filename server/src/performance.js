import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';

const requests = new AsyncLocalStorage();
export function recordCache(outcome) {
  const metrics=requests.getStore();
  if (metrics) metrics.cache[outcome]=(metrics.cache[outcome] || 0)+1;
}
export function recordPool(waiting) {
  const metrics=requests.getStore();
  if(metrics)metrics.pool_waiting_max=Math.max(metrics.pool_waiting_max,waiting || 0);
}
export function recordQuery(duration, rows) {
  const metrics = requests.getStore();
  if (!metrics) return;
  metrics.queries++;
  metrics.db_ms += duration;
  // Application JSON bytes are an estimate, not PostgreSQL wire/billed egress.
  if (process.env.PERF_RESULT_BYTES === 'true') metrics.result_json_bytes += Buffer.byteLength(JSON.stringify(rows ?? []));
}
export function performanceMiddleware(req, res, next) {
  const metrics = { request_id: randomUUID(), queries: 0, db_ms: 0, result_json_bytes: 0,cache:{},pool_waiting_max:0 };
  const start = performance.now();
  res.set('X-Request-Id', metrics.request_id);
  res.once('finish', () => {
    if (process.env.PERF_LOG_ENABLED !== 'true') return;
    // Route templates only: never log query strings, names, QR tokens or bodies.
    console.info(JSON.stringify({ type: 'request_performance', ...metrics,
      method: req.method, route: req.route?.path || 'unmatched', status: res.statusCode,
      event_id:Number(res.getHeader('X-Bimtek-Event')) || null,role:req.user?.role || 'public',
      duration_ms: Math.round((performance.now() - start) * 100) / 100,
      response_bytes: Number(res.getHeader('Content-Length')) || 0 }));
  });
  requests.run(metrics, next);
}
