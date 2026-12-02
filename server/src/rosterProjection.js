import { unifiedStorage } from './unifiedStorage.js';
export function relationalRosterEnabled() {
  if (process.env.RELATIONAL_ROSTER_ENABLED !== 'true') return false;
  if (!unifiedStorage()) throw new Error('Relational roster requires unified storage and staging migrations.');
  return true;
}
export const projectedMappingsSql = `SELECT l.id AS account_id,l.name AS lo_name,m.venue_id,m.code_key AS code,
  m.position_key AS position,m.name_key,m.school_ids
  FROM public.event_lo_assignments m JOIN active_owners l ON m.account_id=l.id::text
  WHERE m.event_id=NULLIF(current_setting('app.event_id',true),'')::int AND m.venue_id=l.venue_id
    AND m.venue_id IN (SELECT venue_id FROM candidate_people)`;
export const projectedSchoolsSql = `SELECT npsn,name,venue,facilitator FROM public.event_schools
  WHERE event_id=NULLIF(current_setting('app.event_id',true),'')::int`;
