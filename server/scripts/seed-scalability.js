import 'dotenv/config';
import pg from 'pg';
import { randomBytes, scryptSync } from 'node:crypto';
import { mkdir,writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

if (process.env.SCALABILITY_STAGING!=='I_CONFIRM_NON_PRODUCTION' || !process.env.STAGING_DATABASE_URL) throw new Error('Staging confirmation and STAGING_DATABASE_URL required.');
const event=Number(process.env.FIXTURE_EVENT_ID || 4004), count=Number(process.env.FIXTURE_PEOPLE || 5000);
if (!Number.isSafeInteger(event) || event<1000 || !Number.isSafeInteger(count) || count<10 || count>5000) throw new Error('Use a NEW fixture event >=1000 and 10–5000 people.');
const pool=new pg.Pool({connectionString:process.env.STAGING_DATABASE_URL,max:1});
const db=await pool.connect();
try {
  await db.query('BEGIN');
  await db.query("SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='120s'");
  if (!(await db.query('SELECT unified FROM public.bimtek_storage WHERE id=1')).rows[0]?.unified) throw new Error('Unified storage is required.');
  // Unique metadata insertion refuses reuse and leaves all existing events intact.
  await db.query("INSERT INTO public.bimtek_events(id,name,schema_name,status) VALUES($1,$2,$3,'draft')",[event,`Synthetic load ${event}`,`bimtek_${event}`]);
  await db.query(`SET LOCAL app.event_id='${event}'; SET LOCAL ROLE bimtek_app`);
  await db.query("INSERT INTO public.event_settings(event_id,id,event_name,venue_secret) VALUES($1,1,$2,$3)",[event,`Synthetic load ${event}`,randomBytes(32).toString('hex')]);
  const {rows:[venue]}=await db.query("INSERT INTO public.event_venues(event_id,name,lat,lng,radius_m) VALUES($1,'Synthetic Venue',-6.123456,106.123456,150) RETURNING id,name,lat,lng",[event]);
  const {rows:[session]}=await db.query(`INSERT INTO public.event_sessions(event_id,name,role,starts_at,ends_at,venue_ids,is_test)
    VALUES($1,'Synthetic attendance','peserta',now()-interval '5 minutes',now()+interval '2 hours',$2,false) RETURNING id`,[event,[venue.id]]);
  const owners=[],lo=[],assignments={},people=[],schools=[];
  for (let i=0;i<100;i++) {
    const username=`load-${event}-lo-${i}`,password=randomBytes(20).toString('hex'),salt=randomBytes(16);
    const stored=`scrypt$${salt.toString('hex')}$${scryptSync(password,salt,32).toString('hex')}`;
    const {rows:[account]}=await db.query(`INSERT INTO public.event_lo_accounts(event_id,name,username,password_hash,venue_id)
      VALUES($1,$2,$3,$4,$5) RETURNING id,name`,[event,`Synthetic LO ${i}`,username,stored,venue.id]);
    owners.push({username,password,id:account.id});
    lo.push({name:account.name,venue:venue.name,venue_id:venue.id,account_id:account.id});assignments[account.id]=[];
  }
  for (let i=0;i<count;i++) {
    const owner=lo[i%lo.length],code=`LOAD-${event}-${i}`,name=`Synthetic Person ${i}`,npsn=`T${String(i).padStart(7,'0')}`;
    const school=`Synthetic School ${i}`;
    const {rows:[person]}=await db.query(`INSERT INTO public.event_people(event_id,code,name,role,position,venue_id,npsn,institution)
      VALUES($1,$2,$3,'peserta','Bendahara',$4,$5,$6) RETURNING id`,[event,code,name,venue.id,npsn,school]);
    people.push({id:person.id,code,role:'peserta',lat:venue.lat,lng:venue.lng});
    assignments[owner.account_id].push({code,name,position:'Bendahara',npsn,venue_id:venue.id});
    schools.push({npsn,name:school,venue:venue.name,lo:owner.name,facilitator:null});
  }
  await db.query('INSERT INTO public.event_assignment_roster(event_id,id,data) VALUES($1,1,$2)',[event,JSON.stringify({lo,schools,facilitators:[],participants:[],attendance_assignments:assignments,venues:[venue.name]})]);
  const folder=new URL('../data/',import.meta.url);await mkdir(folder,{recursive:true});
  const file=new URL(`scalability-${event}.local.json`,folder);
  await writeFile(file,JSON.stringify({event,session:session.id,people,owners}),{flag:'wx',mode:0o600});
  await db.query('COMMIT');
  console.log(JSON.stringify({fixture:fileURLToPath(file),event,people:count,lo:100,production:false}));
} catch(error) {await db.query('ROLLBACK').catch(()=>{});console.error('Fixture creation aborted',error.code || error.name);process.exitCode=1;}
finally{db.release();await pool.end();}
