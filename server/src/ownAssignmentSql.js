// Project only the authenticated LO's school/facilitator data inside PostgreSQL.
// Keep the live account check; this result must not confer authorization itself.
export const ownAssignmentSql = `SELECT jsonb_build_object(
    'lo',jsonb_build_array(own.entry),
    'facilitators',(SELECT COALESCE(jsonb_agg(f),'[]'::jsonb)
      FROM jsonb_array_elements(r.data->'facilitators') f
      WHERE f->>'venue'=own.entry->>'venue' AND f->>'lo'=own.entry->>'name'),
    'schools',(SELECT COALESCE(jsonb_agg(s),'[]'::jsonb)
      FROM jsonb_array_elements(r.data->'schools') s
      WHERE s->>'venue'=own.entry->>'venue' AND s->>'lo'=own.entry->>'name')
  ) AS data FROM assignment_roster r
  JOIN lo_accounts l ON l.id=$1 AND l.active AND l.venue_id=$2
  CROSS JOIN LATERAL jsonb_array_elements(r.data->'lo') WITH ORDINALITY own(entry,ordinal)
  WHERE r.id=1 AND own.entry->'account_id'=to_jsonb(l.id)
    AND own.entry->'venue_id'=to_jsonb(l.venue_id)
  ORDER BY own.ordinal LIMIT 1`;
