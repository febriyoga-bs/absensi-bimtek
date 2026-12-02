import { createHash, randomUUID } from 'node:crypto';
import { createAsyncCache } from './asyncCache.js';
import { eventId } from './eventContext.js';
import { HttpError } from './util.js';
import { recordCache } from './performance.js';

const unlock = "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) else return 0 end";
const publish = "if redis.call('GET',KEYS[1])==ARGV[1] then redis.call('SET',KEYS[2],ARGV[2],'PX',ARGV[3]); redis.call('DEL',KEYS[1]); return 1 else return 0 end";
async function restCommand(command) {
  const url = new URL(process.env.UPSTASH_REDIS_REST_URL);
  if (url.protocol!=='https:') throw new Error('Redis REST requires HTTPS');
  const response = await fetch(url,{method:'POST',headers:{Authorization:`Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`,
    'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(1000)});
  if (!response.ok) throw new Error('Cache unavailable');
  const data = await response.json();
  if (data.error) throw new Error('Cache command failed');
  return data.result;
}

export function createSharedCache({namespace,ttl=10000,maxEntries=32,revision=async()=>0,
  command=restCommand,enabled=()=>process.env.SHARED_CACHE_ENABLED==='true'}={}) {
  const local = createAsyncCache({ttl:1000,maxEntries});
  const fallback = createAsyncCache({ttl,maxEntries});
  let unavailableUntil = 0;
  return {
    clear() { local.clear(); fallback.clear(); },
    get(key,load) {
      const scopedKey=JSON.stringify([eventId(),key]);
      if (!enabled()) return fallback.get(scopedKey,load);
      if (!process.env.CACHE_NAMESPACE) throw new Error('CACHE_NAMESPACE must identify this staging/deployment environment');
      return local.get(scopedKey,async()=>{
        if (unavailableUntil>Date.now()) return fallback.get(scopedKey,load);
        // Revision is read from PostgreSQL; a failed Redis invalidation cannot
        // expose an old roster version. No auth decisions use cached data.
        const version = await revision();
        const digest = createHash('sha256').update(JSON.stringify([eventId(),namespace,key,version])).digest('hex');
        const cacheKey = `${process.env.CACHE_NAMESPACE}:v1:${digest}`;
        const lockKey = `${cacheKey}:lock`, owner = randomUUID();
        let acquired;
        try {
          const saved = await command(['GET',cacheKey]);
          if (saved!==null) { recordCache('shared_hit'); return JSON.parse(saved); }
          recordCache('shared_miss');
          acquired = await command(['SET',lockKey,owner,'NX','PX','10000']);
        } catch {
          recordCache('shared_fallback');
          unavailableUntil=Date.now()+5000;
          return fallback.get(scopedKey,load);
        }
        if (acquired) {
          try {
            const value = await load();
            const encoded = JSON.stringify(value);
            if (encoded!==undefined && Buffer.byteLength(encoded)<=2*1024*1024) {
              await command(['EVAL',publish,'2',lockKey,cacheKey,owner,encoded,String(ttl)]).catch(()=>{});
            }
            return value;
          } finally {
            await command(['EVAL',unlock,'1',lockKey,owner]).catch(()=>{});
          }
        }
        const until = Date.now()+2000;
        recordCache('shared_wait');
        while (Date.now()<until) {
          await new Promise(resolve=>setTimeout(resolve,100));
          try {
            const saved = await command(['GET',cacheKey]);
            if (saved!==null) return JSON.parse(saved);
          } catch { unavailableUntil=Date.now()+5000; return fallback.get(scopedKey,load); }
        }
        throw new HttpError(503,'Ringkasan sedang diperbarui. Coba lagi sebentar.');
      });
    },
  };
}
