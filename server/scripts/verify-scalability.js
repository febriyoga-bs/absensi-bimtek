import 'dotenv/config';
import pg from 'pg';
import { readFileSync } from 'node:fs';
if(process.env.SCALABILITY_STAGING!=='I_CONFIRM_NON_PRODUCTION' || !process.env.STAGING_DATABASE_URL)throw new Error('Staging confirmation required');
const fixture=JSON.parse(readFileSync(process.argv[2],'utf8'));
if(!Number.isSafeInteger(fixture.event) || fixture.event<1000)throw new Error('Synthetic fixture event required');
const pool=new pg.Pool({connectionString:process.env.STAGING_DATABASE_URL,max:1});
try{
  const ids=fixture.people.map(person=>person.id);
  const {rows:[counts]}=await pool.query(`SELECT count(*)::int AS recorded,
    count(*) FILTER(WHERE status IN ('valid','review'))::int AS accepted,
    count(*) FILTER(WHERE photo_path IS NOT NULL)::int AS photos,
    count(DISTINCT person_id)::int AS unique_people
    FROM public.event_attendance WHERE event_id=$1 AND session_id=$2 AND person_id=ANY($3::int[])`,[fixture.event,fixture.session,ids]);
  const passed=Object.values(counts).every(value=>value===ids.length);
  console.log(JSON.stringify({event:fixture.event,expected:ids.length,...counts,passed,storageBytesVerified:false}));
  if(!passed)process.exitCode=1;
}finally{await pool.end();}
