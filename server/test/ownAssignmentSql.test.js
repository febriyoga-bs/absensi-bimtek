import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { ownAssignmentSql } from '../src/ownAssignmentSql.js';

test('own assignment projection excludes unrelated schools and checks account activation and venue', async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE TABLE assignment_roster(id int,data jsonb);
      CREATE TABLE lo_accounts(id int,venue_id int,active boolean);
      INSERT INTO lo_accounts VALUES(1,10,true),(2,20,true)`);
    const roster = {lo:[{account_id:1,venue_id:10,name:'Same',venue:'A'},{account_id:2,venue_id:20,name:'Same',venue:'B'}],
      schools:[{npsn:'1',venue:'A',lo:'Same'},{npsn:'2',venue:'B',lo:'Same'}],
      facilitators:[{name:'Own',venue:'A',lo:'Same'},{name:'Other',venue:'B',lo:'Same'}],participants:['large private payload']};
    await db.query('INSERT INTO assignment_roster VALUES(1,$1)',[JSON.stringify(roster)]);
    const {rows:[result]} = await db.query(ownAssignmentSql,[1,10]);
    assert.deepEqual(result.data,{lo:[roster.lo[0]],schools:[roster.schools[0]],facilitators:[roster.facilitators[0]]});
    assert.equal((await db.query(ownAssignmentSql,[1,20])).rows.length,0);
    await db.exec('UPDATE lo_accounts SET active=false WHERE id=1');
    assert.equal((await db.query(ownAssignmentSql,[1,10])).rows.length,0);
  } finally { await db.close(); }
});
