import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { loadDatabaseUrl, validateConfig } from '../src/config';
import { configureApp } from '../src/main';
import { EVENT_STORE, type EventStorePort } from '../src/modules/event-store/event-store.port';

const schema = 'test_m3_' + randomUUID().replaceAll('-', '');
const url = new URL(loadDatabaseUrl());
url.searchParams.set('options', '-c search_path=' + schema);
const email = randomUUID() + '@example.test';
const password = randomUUID();
let app: INestApplication;
let pool: Pool;
let teacher: string;
let created = false;

const api = () => request(app.getHttpServer());
const login = (address: string, value: string) =>
  api().post('/api/auth/login').send({ email: address, password: value });
const create = (token: string) => api().post('/api/sessions').auth(token, { type: 'bearer' });
const state = (id: string, token: string) =>
  api().get('/api/sessions/' + id + '/state').auth(token, { type: 'bearer' });
const join = (code: string, commandId: string, teamName = 'Blue') =>
  api().post('/api/sessions/' + code + '/join').send({ teamName, commandId });

beforeAll(async () => {
  const config = validateConfig({ DATABASE_URL: url.href, JWT_SECRET: randomUUID(), LOG_LEVEL: 'silent' });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.register(config)] }).compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  pool = app.get(Pool);
  await pool.query('CREATE SCHEMA ' + schema);
  created = true;
  expect((await pool.query('SELECT current_schema() AS name')).rows[0].name).toBe(schema);
  await pool.query(readFileSync('db/schema.sql', 'utf8'));
  const env = { ...process.env, NODE_ENV: 'development', DATABASE_URL: url.href,
    DEV_TEACHER_EMAIL: email, DEV_TEACHER_PASSWORD: password };
  execFileSync(process.execPath, ['db/seed.js'], { env });
  execFileSync(process.execPath, ['db/seed.js'], { env });
  teacher = (await login(email, password).expect(200)).body.token;
}, 30000);

afterAll(async () => {
  try {
    if (created) await pool.query('DROP SCHEMA ' + schema + ' CASCADE');
  } finally {
    await app?.close();
  }
});

it('seeds one Argon2 teacher and authenticates with an expiring teacher token', async () => {
  const { rows } = await pool.query('SELECT id,password_hash FROM teachers');
  expect(rows).toHaveLength(1);
  expect(rows[0].password_hash).toMatch(/^\$argon2id\$/);
  expect(app.get(JwtService).verify(teacher)).toMatchObject({
    sub: rows[0].id, role: 'TEACHER', exp: expect.any(Number),
  });
  const wrong = await login(email, randomUUID()).expect(401);
  await login('missing@example.test', password).expect(401, wrong.body);
});

it('rejects missing, invalid and expired bearer tokens', async () => {
  await api().post('/api/sessions').expect(401);
  await create(teacher + 'x').expect(401);
  const expired = app.get(JwtService).sign({ role: 'TEACHER', sub: randomUUID() }, { expiresIn: -1 });
  await state(randomUUID(), expired).expect(401);
});

it('commits concurrent retries once and isolates students by session', async () => {
  const { body: room } = await create(teacher).expect(201);
  const other = (await create(teacher).expect(201)).body;
  await state(room.sessionId, teacher).expect(200, {
    sessionId: room.sessionId, phase: 'LOBBY', teamCount: 0, lastSequenceNumber: 0,
    currentRoundNumber: 0, expiresAt: null,
  });
  const command = randomUUID();
  const [first, retry] = await Promise.all([
    join(room.code, command).expect(201), join(room.code, command).expect(201),
  ]);
  const { token, teamId } = first.body;
  expect(retry.body.teamId).toBe(teamId);
  await join(room.code, randomUUID(), ' Blue ').expect(409);
  await join(room.code, command, 'Red').expect(409);
  await join(other.code, command).expect(409);
  expect((await state(other.sessionId, teacher).expect(200)).body.teamCount).toBe(0);
  await join(other.code, randomUUID()).expect(201);
  await create(token).expect(403);
  await state(other.sessionId, token).expect(403);
  const current = await state(room.sessionId, token).expect(200);
  expect(current.body).toMatchObject({ teamCount: 1, lastSequenceNumber: 1 });
  await state(room.sessionId, teacher).expect(200, current.body);
  const events = await app.get<EventStorePort>(EVENT_STORE).readEvents(room.sessionId);
  expect(events).toEqual([expect.objectContaining({
    type: 'TeamJoined', actorId: teamId, commandId: command, sequenceNumber: 1,
    payload: { teamId, teamName: 'Blue' },
  })]);
  expect((await pool.query('SELECT score FROM leaderboard_projections WHERE session_id=$1',
    [room.sessionId])).rows).toEqual([{ score: 0 }]);
});

it('checks teacher ownership, missing rooms, lobby and input', async () => {
  const { body: room } = await create(teacher).expect(201);
  const { rows: [other] } = await pool.query(
    'INSERT INTO teachers(email,password_hash,display_name) SELECT $1,password_hash,display_name FROM teachers LIMIT 1 RETURNING id',
    [randomUUID() + '@example.test'],
  );
  await state(room.sessionId, app.get(JwtService).sign({ role: 'TEACHER', sub: other.id })).expect(403);
  await state(randomUUID(), teacher).expect(404);
  await join('missing', randomUUID()).expect(404);
  await join(room.code, randomUUID(), '  ').expect(400);
  await join(room.code, 'invalid').expect(400);
  await pool.query("UPDATE session_projections SET phase='ACTIVE' WHERE session_id=$1", [room.sessionId]);
  await join(room.code, randomUUID()).expect(409);
});
