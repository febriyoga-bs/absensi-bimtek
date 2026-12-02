import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { performanceMiddleware, recordQuery } from '../src/performance.js';

test('performance logs contain route templates and counts, without result data or query parameters', () => {
  const original = console.info, enabled = process.env.PERF_LOG_ENABLED, bytes = process.env.PERF_RESULT_BYTES;
  const logs = [];
  try {
    process.env.PERF_LOG_ENABLED = 'true'; process.env.PERF_RESULT_BYTES = 'true';
    console.info = value => logs.push(JSON.parse(value));
    const res = new EventEmitter();
    res.set = () => {}; res.getHeader = () => '42'; res.statusCode = 200;
    performanceMiddleware({method:'GET',route:{path:'/people/:id'},query:{token:'SECRET'}}, res, () => {
      recordQuery(12, [{name:'PRIVATE'}]);
    });
    res.emit('finish');
    assert.equal(logs[0].queries,1);
    assert.equal(logs[0].db_ms,12);
    assert.equal(logs[0].route,'/people/:id');
    assert.equal(logs[0].result_json_bytes,Buffer.byteLength(JSON.stringify([{name:'PRIVATE'}])));
    assert.ok(!JSON.stringify(logs).includes('SECRET'));
    assert.ok(!JSON.stringify(logs).includes('PRIVATE'));
  } finally {
    console.info = original;
    if (enabled === undefined) delete process.env.PERF_LOG_ENABLED; else process.env.PERF_LOG_ENABLED=enabled;
    if (bytes === undefined) delete process.env.PERF_RESULT_BYTES; else process.env.PERF_RESULT_BYTES=bytes;
  }
});
