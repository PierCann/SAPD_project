const { Client } = require('pg');
const argon2 = require('argon2');
const { loadDatabaseUrl, loadEnvironment } = require('../src/config.ts');

async function seed() {
  const env = loadEnvironment();
  if (env.NODE_ENV !== 'development') throw new Error('Development only');
  const email = env.DEV_TEACHER_EMAIL?.trim().toLowerCase();
  const password = env.DEV_TEACHER_PASSWORD;
  if (!email || !password?.trim()) throw new Error('Missing credentials');
  const hash = await argon2.hash(password);
  const client = new Client({ connectionString: loadDatabaseUrl(), connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    await client.query(
      'INSERT INTO teachers(email,password_hash,display_name) VALUES ($1,$2,$1) ON CONFLICT(email) DO NOTHING',
      [email, hash],
    );
  } finally {
    await client.end();
  }
}

seed().catch(error => {
  console.error('Seed failed', error.code ?? 'Check NODE_ENV=development, DEV_TEACHER_EMAIL and DEV_TEACHER_PASSWORD');
  process.exitCode = 1;
});
