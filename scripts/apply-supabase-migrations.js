const fs = require('fs');
const path = require('path');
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

  await client.query(
    `INSERT INTO public.locations (id, type, name, address, is_active)
     VALUES ('3523e58e-9a30-47a5-a698-3181f182468e', 'WAREHOUSE', 'Central Warehouse', 'Main Warehouse', true)
     ON CONFLICT (id) DO UPDATE SET type = EXCLUDED.type, name = EXCLUDED.name, is_active = true`
  );
  await client.query(
    `INSERT INTO public.warehouses (id, location_id, name, address, is_default)
     VALUES ('4523e58e-9a30-47a5-a698-3181f182468e', '3523e58e-9a30-47a5-a698-3181f182468e', 'Central Warehouse', 'Main Warehouse', true)
     ON CONFLICT (id) DO UPDATE SET location_id = EXCLUDED.location_id, name = EXCLUDED.name, is_default = true`
  );

  const replacementFunctions = [
    '_internal_establish_rpc_context',
    '_internal_clear_rpc_context',
    'check_customer_privileged_updates',
    'check_supplier_privileged_updates',
    'rpc_record_jar_movement',
    'rpc_create_customer_order',
    'rpc_execute_delivery_stop',
    'rpc_cancel_customer_order',
  ];

  for (const name of replacementFunctions) {
    const result = await client.query(
      "SELECT p.oid::regprocedure::text AS signature FROM pg_proc AS p JOIN pg_namespace ns ON p.pronamespace = ns.oid WHERE ns.nspname = 'public' AND p.proname = $1",
      [name]
    );
    for (const row of result.rows) {
      await client.query(`DROP FUNCTION ${row.signature} CASCADE`);
    }
  }

  const migrationsDirectory = 'supabase/migrations';
  const startAt = '20261104000005_remediation_round_7.sql';
  const files = fs.readdirSync(migrationsDirectory)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of files) {
    if (file < startAt) continue;
    const sql = fs.readFileSync(path.join(migrationsDirectory, file), 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('COMMIT');
      console.log(`APPLIED ${file}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw new Error(`FAILED ${file}: ${error.message}`);
    }
  }

  await client.end();
}

main().catch(async (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
