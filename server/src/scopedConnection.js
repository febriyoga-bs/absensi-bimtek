import { searchPathSql } from './eventContext.js';
import { eventSql } from './unifiedStorage.js';
import { recordQuery } from './performance.js';

/** Keep every checkout scoped, including callers that do not open a transaction. */
export function scopedConnection(client, event) {
  let transaction = false;
  const measuredQuery=async(text,params)=>{
    const started=performance.now();
    const result=await client.query(eventSql(text),params);
    recordQuery(performance.now()-started,result.rows);
    return result;
  };
  return {
    async query(text, params) {
      if (typeof text === 'string' && /^\s*BEGIN\s*;?\s*$/i.test(text)) {
        const result = await client.query('BEGIN');
        transaction = true;
        await client.query(searchPathSql(event));
        return result;
      }
      if (transaction) {
        const result = await measuredQuery(text, params);
        if (typeof text === 'string' && /^\s*(COMMIT|ROLLBACK)\s*;?\s*$/i.test(text)) transaction = false;
        return result;
      }
      try {
        await client.query(`BEGIN; ${searchPathSql(event)}`);
        const result = await measuredQuery(text, params);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      }
    },
    release: (...args) => client.release(...args),
  };
}
