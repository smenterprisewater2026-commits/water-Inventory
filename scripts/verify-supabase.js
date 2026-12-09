const fs = require('fs');
const pg = require('pg');

function loadEnv(filePath) {
  const env = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const separator = line.indexOf('=');
    if (separator > 0 && !line.startsWith('#')) {
      env[line.slice(0, separator)] = line.slice(separator + 1);
    }
  }
  return env;
}

async function main() {
  const env = loadEnv('.env.local');
  const client = new pg.Client({
    connectionString: env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();

  const counts = await client.query(
    `SELECT count(*)::int AS public_tables,
            count(*) FILTER (WHERE relrowsecurity)::int AS rls_tables
     FROM pg_class pc
     JOIN pg_namespace ns ON ns.oid = pc.relnamespace
     WHERE ns.nspname = 'public' AND pc.relkind = 'r'`
  );

  const keyTables = await client.query(
    `SELECT count(*)::int AS key_tables
     FROM pg_tables
     WHERE schemaname = 'public'
       AND tablename IN (
         'business_settings','locations','warehouses','profiles','customers','suppliers','products',
         'inventory_balances','orders','delivery_stops','invoices','expenses','audit_logs'
       )`
  );

  console.log(JSON.stringify({ ...counts.rows[0], ...keyTables.rows[0] }));
  await client.end();
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
