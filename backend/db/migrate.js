const { readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { Client } = require('pg');

async function migrate() {
  const local = existsSync(join(__dirname, '../src/config.ts'));
  const { loadDatabaseUrl } = local ? require('../src/config.ts') : require('../config.js');
  const client = new Client({ connectionString: loadDatabaseUrl(), connectionTimeoutMillis: 5000 });
  const sql = readFileSync(join(__dirname, 'schema.sql'), 'utf8');
  await client.connect();
  try {
    // PostgreSQL runs a single multi-statement query in one implicit transaction.
    await client.query(sql);
    console.log('Database schema applied');
  } finally {
    await client.end();
  }
}

migrate().catch(error => {
  console.error('Migration failed', error.code ?? 'Check database configuration');
  process.exitCode = 1;
});
