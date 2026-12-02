import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { projectedMappingsSql } from '../src/rosterProjection.js';

test('projection preserves duplicate school identities, event isolation and transactional import parity', async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE bimtek_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
      CREATE TABLE public.event_assignment_roster(event_id int,id int,data jsonb,PRIMARY KEY(event_id,id));
      GRANT USAGE ON SCHEMA public TO bimtek_app`);
    const roster = {attendance_assignments:{'1':[
      {code:'B-1',name:'Test Person',position:' Bendahara ',npsn:'12345678; 87654321',venue_id:1},
    ]},schools:[{npsn:'12345678',name:'Same School',venue:'A',lo:'LO A'},
      {npsn:'12345678',name:'Same School',venue:'B',lo:'LO B'}]};
    for (const id of [3,4,5]) await db.query('INSERT INTO public.event_assignment_roster VALUES($1,1,$2)',[id,JSON.stringify(roster)]);
    const migration = readFileSync(new URL('../migrations/001-roster-projection.sql',import.meta.url),'utf8');
    await db.exec('BEGIN'); await db.exec(migration); await db.exec('COMMIT');
    for (const id of [3,4,5]) {
      await db.exec(`BEGIN; SET LOCAL ROLE bimtek_app; SET LOCAL app.event_id='${id}'`);
      const schools = (await db.query('SELECT entry FROM public.event_schools ORDER BY ordinal')).rows.map(row=>row.entry);
      assert.deepEqual(schools,roster.schools);
      const {rows:[assignment]} = await db.query('SELECT * FROM public.event_lo_assignments');
      assert.equal(assignment.event_id,id);
      assert.equal(assignment.name_key,'testperson');
      assert.equal(assignment.position_key,'bendahara');
      assert.deepEqual(assignment.school_ids,['12345678','87654321']);
      assert.deepEqual(assignment.entry,roster.attendance_assignments['1'][0]);
      const {rows:matches}=await db.query(`WITH active_owners AS (SELECT 1 AS id,'LO A'::text AS name,1 AS venue_id),
        candidate_people AS (SELECT 1 AS venue_id) ${projectedMappingsSql}`);
      assert.deepEqual(matches,[{account_id:1,lo_name:'LO A',venue_id:1,code:'b-1',position:'bendahara',name_key:'testperson',school_ids:['12345678','87654321']}]);
      await db.exec('ROLLBACK');
    }
    await db.exec('BEGIN');
    await db.query("UPDATE public.event_assignment_roster SET data='{}' WHERE event_id=5");
    assert.equal((await db.query('SELECT * FROM public.event_schools WHERE event_id=5')).rows.length,0);
    await db.exec('ROLLBACK');
    assert.equal((await db.query('SELECT * FROM public.event_schools WHERE event_id=5')).rows.length,2);
    await db.query("UPDATE public.event_assignment_roster SET data='{}' WHERE event_id=5");
    assert.equal((await db.query('SELECT * FROM public.event_lo_assignments WHERE event_id=5')).rows.length,0);
    assert.equal((await db.query('SELECT * FROM public.event_lo_assignments WHERE event_id=4')).rows.length,1);
  } finally { await db.close(); }
});
