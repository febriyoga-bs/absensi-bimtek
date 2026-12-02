import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { rawPool } from '../src/db.js';
import { eventContext } from '../src/eventContext.js';
import { receiptContext, readReceipt, commitAttendanceReceipt } from '../src/attendanceReceipt.js';

test('concurrent identical attendance receipts commit once and changed data cannot reuse a key',async()=>{
  const db=new PGlite(); let tail=Promise.resolve();
  const oldConnect=rawPool.connect,oldQuery=rawPool.query,oldFlag=process.env.ATTENDANCE_IDEMPOTENCY_ENABLED;
  rawPool.connect=async()=>{const previous=tail;let release;tail=new Promise(resolve=>release=resolve);await previous;
    return {query:async(sql,params)=>params?.length ? db.query(sql,params) : (await db.exec(sql)).at(-1),release};};
  rawPool.query=async(sql,params)=>{const c=await rawPool.connect();try{return await c.query(sql,params);}finally{c.release();}};
  try {
    process.env.ATTENDANCE_IDEMPOTENCY_ENABLED='true';
    await db.exec(`CREATE ROLE bimtek_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
      CREATE TABLE public.bimtek_storage(id int,unified boolean); INSERT INTO public.bimtek_storage VALUES(1,true);
      CREATE TABLE public.event_attendance(event_id int NOT NULL DEFAULT NULLIF(current_setting('app.event_id',true),'')::int,
        id serial,person_id int,session_id int,status text,PRIMARY KEY(event_id,id),UNIQUE(event_id,person_id,session_id));
      GRANT USAGE ON SCHEMA public TO bimtek_app;
      GRANT SELECT,INSERT ON public.event_attendance TO bimtek_app;
      GRANT USAGE ON SEQUENCE public.event_attendance_id_seq TO bimtek_app`);
    await db.exec(readFileSync(new URL('../migrations/004-attendance-receipts.sql',import.meta.url),'utf8'));
    const req={get:()=> 'synthetic-request-key-123',body:{person:1}};
    await eventContext.run({id:4},async()=>{
      const context=receiptContext(req,'LO 1');
      const sql="INSERT INTO attendance(person_id,session_id,status) VALUES(1,1,'valid') ON CONFLICT(person_id,session_id) DO NOTHING RETURNING id";
      const save=()=>commitAttendanceReceipt(context,sql,[],row=>({id:row.id,status:'valid'}));
      const [a,b]=await Promise.all([save(),save()]);
      assert.deepEqual(a.response,b.response);
      assert.equal(b.replayed,true);
      assert.equal((await db.query('SELECT count(*)::int AS n FROM public.event_attendance')).rows[0].n,1);
      assert.deepEqual(await readReceipt(context),a.response);
      const changed=receiptContext({...req,body:{person:2}},'LO 1');
      await assert.rejects(readReceipt(changed),error=>error.status===409);
      const differentActor=receiptContext(req,'LO 2');
      assert.equal(await readReceipt(differentActor),null);
      const failing=receiptContext({get:()=> 'synthetic-failing-key-123',body:{person:2}},'LO 1');
      await assert.rejects(commitAttendanceReceipt(failing,
        "INSERT INTO attendance(person_id,session_id,status) VALUES(2,1,'valid') RETURNING id",[],()=>{throw new Error('Response failure');}),/Response failure/);
      assert.equal((await db.query('SELECT count(*)::int AS n FROM public.event_attendance')).rows[0].n,1);
    });
    await eventContext.run({id:5},async()=>assert.equal(await readReceipt(receiptContext(req,'LO 1')),null));
  } finally {
    rawPool.connect=oldConnect;rawPool.query=oldQuery;
    if(oldFlag===undefined)delete process.env.ATTENDANCE_IDEMPOTENCY_ENABLED;else process.env.ATTENDANCE_IDEMPOTENCY_ENABLED=oldFlag;
    await db.close();await rawPool.end();
  }
});
