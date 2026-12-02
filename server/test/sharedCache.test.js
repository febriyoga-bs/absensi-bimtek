import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSharedCache } from '../src/sharedCache.js';
import { eventContext } from '../src/eventContext.js';

test('separate instances share a lease, release only their lease and refresh a changed revision', async () => {
  const old = process.env.CACHE_NAMESPACE;
  process.env.CACHE_NAMESPACE='synthetic-tests';
  const data = new Map(); let version=1,loads=0;
  const command = async ([op,...args]) => {
    if (op==='GET') return data.get(args[0]) ?? null;
    if (op==='SET') { if(data.has(args[0])) return null; data.set(args[0],args[1]); return 'OK'; }
    if (op==='EVAL') {
      const [_script,count,lock,...rest] = args;
      const [cache,owner,value] = count==='2'?rest:[null,...rest];
      if (data.get(lock)!==owner) return 0;
      if (cache) data.set(cache,value);
      data.delete(lock); return 1;
    }
    throw new Error('Unexpected command');
  };
  const options = {namespace:'roster',enabled:()=>true,command,revision:async()=>version};
  const a=createSharedCache(options), b=createSharedCache(options);
  const load = async()=>{loads++;await new Promise(resolve=>setTimeout(resolve,20));return {version};};
  try {
    assert.deepEqual(await Promise.all([a.get('same',load),b.get('same',load)]),[{version:1},{version:1}]);
    assert.equal(loads,1);
    version=2; a.clear();
    assert.deepEqual(await a.get('same',load),{version:2});
    assert.equal(loads,2);
    const other=await eventContext.run({id:5},()=>a.get('same',load));
    assert.deepEqual(other,{version:2}); assert.equal(loads,3);
  } finally { if(old===undefined)delete process.env.CACHE_NAMESPACE;else process.env.CACHE_NAMESPACE=old; }
});

test('cache outage coalesces fallback reads without sharing event data', async()=>{
  const cache=createSharedCache({namespace:'test',enabled:()=>false});
  let loads=0;
  const load=async()=>++loads;
  assert.deepEqual(await Promise.all([cache.get('same',load),cache.get('same',load)]),[1,1]);
  assert.equal(await eventContext.run({id:5},()=>cache.get('same',load)),2);
});
