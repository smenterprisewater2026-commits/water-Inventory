const fs = require('fs');
const pg = require('pg');

const env = {};
for (const line of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) env[line.slice(0, i)] = line.slice(i + 1);
}

(async () => {
  const client = new pg.Client({ connectionString: env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();

  const missingForeignIndexes = await client.query(`
    WITH foreign_keys AS (
      SELECT con.conrelid::regclass AS table_name,
             con.conname,
             (array_agg(a.attname ORDER BY u.ordinality))[1:cardinality(con.conkey)] AS columns
      FROM pg_constraint con
      CROSS JOIN LATERAL unnest(con.conkey) WITH ORDINALITY u(attnum, ordinality)
      JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = u.attnum
      WHERE con.contype = 'f'
      GROUP BY con.conrelid, con.conname, con.conkey
    ), indexed_columns AS (
      SELECT tablename, indexdef FROM pg_indexes WHERE schemaname = 'public'
    )
    SELECT table_name::text, conname
    FROM foreign_keys
    ORDER BY table_name::text, conname
  `);

  const counts = await client.query(`
    SELECT relname AS table_name, n_live_tup AS estimated_rows
    FROM pg_stat_user_tables
    WHERE schemaname = 'public'
    ORDER BY n_live_tup DESC
  `);

  const indexes = await client.query(`
    SELECT tablename, indexname
    FROM pg_indexes
    WHERE schemaname = 'public'
    ORDER BY tablename, indexname
  `);

  console.log(JSON.stringify({ missingForeignIndexes: missingForeignIndexes.rows, counts: counts.rows, indexes: indexes.rows }, null, 2));
  await client.end();
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
