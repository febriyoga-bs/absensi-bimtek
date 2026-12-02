import 'dotenv/config';
import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';

// Deliberately never falls back to DATABASE_URL or starts from the web runtime.
if (process.env.SCALABILITY_STAGING !== 'I_CONFIRM_NON_PRODUCTION' || !process.env.STAGING_DATABASE_URL) {
  throw new Error('Set SCALABILITY_STAGING=I_CONFIRM_NON_PRODUCTION and STAGING_DATABASE_URL to a restored staging database.');
}
const args = process.argv.slice(2);
if (args.some(arg => !['--apply','--dry-run'].includes(arg)) || args.length!==1) throw new Error('Choose exactly --dry-run or --apply');
const directory = new URL('../migrations/',import.meta.url);
const pool = new pg.Pool({connectionString:process.env.STAGING_DATABASE_URL,max:1});
const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query("SELECT pg_advisory_xact_lock(78103421); SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='120s'");
  const {rows:[state]} = await client.query('SELECT unified FROM public.bimtek_storage WHERE id=1');
  if (!state?.unified) throw new Error('Unified storage must be enabled first.');
  await client.query('CREATE TABLE IF NOT EXISTS public.scalability_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  for (const name of readdirSync(directory).filter(name=>/^\d+.*\.sql$/.test(name)).sort()) {
    if ((await client.query('SELECT 1 FROM public.scalability_migrations WHERE name=$1',[name])).rowCount) continue;
    await client.query(readFileSync(new URL(name,directory),'utf8'));
    await client.query('INSERT INTO public.scalability_migrations(name) VALUES($1)',[name]);
    console.log(JSON.stringify({migration:name,mode:args[0]}));
  }
  await client.query(args[0]==='--apply'?'COMMIT':'ROLLBACK');
} catch (error) { await client.query('ROLLBACK').catch(()=>{}); console.error('Migration aborted',error.code || error.name); process.exitCode=1; }
finally { client.release(); await pool.end(); }
