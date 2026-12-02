import { createHash } from 'node:crypto';
import { q, pool } from './db.js';
import { eventId } from './eventContext.js';
import { unifiedStorage } from './unifiedStorage.js';
import { HttpError } from './util.js';

const hash = value=>createHash('sha256').update(value).digest('hex');
export function receiptContext(req,actor) {
  const key=req.get('Idempotency-Key');
  if (process.env.ATTENDANCE_IDEMPOTENCY_ENABLED!=='true' || !key) return null;
  if (!unifiedStorage()) throw new Error('Attendance receipts require unified storage');
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(key)) throw new HttpError(400,'Kunci pengiriman absensi tidak valid.');
  return {key:hash(JSON.stringify([eventId(),actor,key])),actor,hash:hash(JSON.stringify(req.body))};
}
export async function readReceipt(context,query=q) {
  if (!context) return null;
  const {rows:[saved]}=await query(`SELECT request_hash,response FROM public.event_attendance_receipts
    WHERE event_id=$1 AND request_key=$2 AND actor=$3`,[eventId(),context.key,context.actor]);
  if (!saved) return null;
  if (saved.request_hash!==context.hash) throw new HttpError(409,'Kunci pengiriman sudah dipakai untuk data berbeda.');
  return saved.response;
}
// Upload and validation finish BEFORE this transaction. Only the final attendance
// write and durable response receipt are committed together; no event-wide lock.
export async function commitAttendanceReceipt(context,sql,params,toResponse) {
  if (!context) {
    const result=await q(sql,params);
    return {result,response:result.rows[0] ? toResponse(result.rows[0]) : null};
  }
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query("SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='5s'");
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`${eventId()}:${context.key}`]);
    const replay=await readReceipt(context,db.query.bind(db));
    if (replay) { await db.query('COMMIT'); return {response:replay,replayed:true}; }
    const result=await db.query(sql,params);
    const row=result.rows[0], response=row ? toResponse(row) : null;
    if (row) await db.query(`INSERT INTO public.event_attendance_receipts(event_id,request_key,request_hash,actor,attendance_id,response)
      VALUES($1,$2,$3,$4,$5,$6)`,[eventId(),context.key,context.hash,context.actor,row.id,JSON.stringify(response)]);
    await db.query('COMMIT');
    return {result,response};
  } catch (error) { await db.query('ROLLBACK').catch(()=>{}); throw error; }
  finally { db.release(); }
}
