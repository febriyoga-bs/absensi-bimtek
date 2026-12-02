import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { unifyMigration } from '../src/unifyMigration.js';

test('Tahap 3, Tahap 4 and SPAB share public tables with isolated IDs and preserved evidence', async () => {
  const db = new PGlite();
  const client = { query: async (sql, params) => params?.length ? db.query(sql, params) : (await db.exec(sql)).at(-1) };
  try {
    const schema = readFileSync(new URL('../src/schema.sql', import.meta.url), 'utf8');
    await db.exec(`CREATE TABLE public.bimtek_events(id int PRIMARY KEY,name text,schema_name text UNIQUE,status text);
      INSERT INTO public.bimtek_events VALUES (3,'Tahap 3','public','archived'),(4,'Tahap 4','bimtek_4','active'),(5,'SPAB','bimtek_5','draft')`);
    for (const [id, name] of [[3,'public'],[4,'bimtek_4'],[5,'bimtek_5']]) {
      await db.exec(`CREATE SCHEMA IF NOT EXISTS ${name}; SET search_path TO ${name},pg_catalog`);
      await db.exec(schema);
      await db.query("INSERT INTO venues(name,lat,lng) VALUES($1,-6,106)", [`Venue ${id}`]);
      await db.query("INSERT INTO people(code,name,role,venue_id,npsn) VALUES('SAME',$1,'peserta',1,'12345678')", [`Person ${id}`]);
      await db.exec("INSERT INTO sessions(name,role,starts_at,ends_at) VALUES('Same','semua',now(),now()+interval '1 hour')");
      await db.query("INSERT INTO attendance(person_id,session_id,venue_id,status,photo_path) VALUES(1,1,1,'valid',$1)", [`r2:events/${id}/proof.jpg`]);
      await db.query("INSERT INTO venue_arrival_recap(venue_id,marks,representatives) VALUES(1,'{}',$1)", [JSON.stringify({'1':{name:`Representative ${id}`,role:'Perwakilan Sekolah'}})]);
    }
    await db.exec('SET search_path TO public,pg_catalog; BEGIN');
    const result = await unifyMigration(client);
    await db.exec('COMMIT');
    assert.equal(result.summary.length,33);
    assert.ok(result.summary.every(row => row.verified));
    for (const id of [3,4,5]) {
      await db.exec(`BEGIN; SET LOCAL ROLE bimtek_app; SET LOCAL app.event_id='${id}'`);
      const {rows} = await db.query(`SELECT p.name,a.photo_path,r.representatives FROM public.event_people p
        JOIN public.event_attendance a ON a.person_id=p.id
        JOIN public.event_venue_arrival_recap r ON r.venue_id=a.venue_id`);
      assert.equal(rows.length,1);
      assert.equal(rows[0].name,`Person ${id}`);
      assert.equal(rows[0].photo_path,`r2:events/${id}/proof.jpg`);
      assert.equal(rows[0].representatives['1'].name,`Representative ${id}`);
      await db.exec('ROLLBACK');
    }
    assert.equal((await db.query('SELECT count(*)::int AS n FROM bimtek_5.attendance')).rows[0].n,1);
    await db.exec('BEGIN');
    assert.equal((await unifyMigration(client)).alreadyUnified,true);
    await db.exec('ROLLBACK');
  } finally { await db.close(); }
});
