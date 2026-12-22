const { readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const { Client } = require('pg');

async function migrate() {
  const local = existsSync(join(__dirname, '../src/config.ts'));
  const { loadDatabaseUrl } = local ? require('../src/config.ts') : require('../config.js');
  const connectionString = loadDatabaseUrl();
  const sql = readFileSync(join(__dirname, 'schema.sql'), 'utf8');
  let client;
  for (let attempt = 1; ; attempt++) {
    client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
    try {
      await client.connect();
      break;
    } catch (error) {
      await client.end().catch(() => {});
      if (attempt >= 10 || !['ECONNREFUSED', '57P03', 'ETIMEDOUT', 'EAI_AGAIN'].includes(error.code)) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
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
