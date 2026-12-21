const { Client } = require('pg');
const { hash } = require('argon2');
async function seed() {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query('INSERT INTO teachers(email,password_hash,display_name) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      ['qa@example.org', await hash(process.env.QA_PASSWORD), 'QA']);
  } finally { await db.end(); }
}
seed().catch(() => { process.exitCode = 1; });
