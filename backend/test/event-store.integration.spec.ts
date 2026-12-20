import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import { loadDatabaseUrl } from '../src/config';
import { type AppendRequest, SequenceConflictError } from '../src/modules/event-store/event-store.port';
import { GameMemento } from '../src/modules/event-store/game-memento';
import { PostgresEventStoreAdapter } from '../src/modules/event-store/postgres-event-store.adapter';
import { SnapshotCaretaker } from '../src/modules/event-store/snapshot-caretaker';

const schema = 'test_m2_' + randomUUID().replaceAll('-', '');
const url = new URL(loadDatabaseUrl());
url.searchParams.set('options', '-c search_path=' + schema);
const pool = new Pool({ connectionString: url.href, connectionTimeoutMillis: 3000 });
const store = new PostgresEventStoreAdapter(pool);
const ddl = readFileSync('db/schema.sql', 'utf8');
let sessionId: string;
let teamId: string;
let created = false;

beforeAll(async () => {
  await pool.query('CREATE SCHEMA ' + schema);
  created = true;
  expect((await pool.query('SELECT current_schema() AS name')).rows[0].name).toBe(schema);
  await pool.query(ddl);
  await pool.query(ddl);
});

afterAll(async () => {
  try {
    if (created) await pool.query('DROP SCHEMA ' + schema + ' CASCADE');
  } finally {
    await pool.end();
  }
});

beforeEach(async () => {
  sessionId = randomUUID();
  teamId = randomUUID();
  const teacher = randomUUID();
  await pool.query('INSERT INTO teachers(id,email,password_hash,display_name) VALUES ($1,$2,$3,$4)',
    [teacher, teacher + '@example.test', 'fixture', 'Test']);
  await pool.query('INSERT INTO sessions(id,code,teacher_id) VALUES ($1,$2,$3)', [sessionId, randomUUID(), teacher]);
  await pool.query('INSERT INTO teams(id,session_id,name) VALUES ($1,$2,$3)', [teamId, sessionId, 'Test']);
});

function batch(firstSequenceNumber = 1): AppendRequest {
  return {
    sessionId, commandId: randomUUID(), actorRole: 'STUDENT', actorId: teamId, firstSequenceNumber,
    events: [{ type: 'AnswerSubmitted', payload: { choice: 1 } }, { type: 'ScoreUpdated', payload: {} }],
    projections: [
      { kind: 'session', phase: 'ACTIVE', currentRoundNumber: 1, teamCount: 1, expiresAt: null },
      { kind: 'score', teamId, teamName: 'Test', delta: 100, correctStreak: 1 },
      { kind: 'answer', teamId, roundNumber: 1, isCorrect: true, pointsEarned: 100 },
    ],
  };
}

it('applies the schema twice and reads ordered events after an exclusive cursor', async () => {
  await store.append(batch());
  await store.append({ ...batch(3), projections: [] });
  expect((await store.readEvents(sessionId)).map(e => e.sequenceNumber)).toEqual([1, 2, 3, 4]);
  expect((await store.readEvents(sessionId, 2)).map(e => e.sequenceNumber)).toEqual([3, 4]);
  await expect(pool.query('DELETE FROM domain_events WHERE session_id=$1', [sessionId]))
    .rejects.toMatchObject({ code: '55000' });
});

it('returns the original batch on concurrent retries and applies points once', async () => {
  const request = batch();
  const results = await Promise.all([store.append(request), store.append(request)]);
  expect(results.map(r => r.status).sort()).toEqual(['committed', 'duplicate']);
  expect(results[0].events).toEqual(results[1].events);
  expect(await store.append({ ...request, firstSequenceNumber: 3 }))
    .toEqual({ status: 'duplicate', events: results[0].events });
  expect(await store.readEvents(sessionId)).toHaveLength(2);
  const scores = await pool.query('SELECT score FROM leaderboard_projections WHERE session_id=$1', [sessionId]);
  expect(scores.rows).toEqual([{ score: 100 }]);
  await expect(store.append({ ...request, actorId: randomUUID(), firstSequenceNumber: 3 }))
    .rejects.toMatchObject({ code: 'COMMAND_CONFLICT' });
});

it('commits the answer statement once and rolls back a different command for the same team', async () => {
  const request = batch();
  const [state, score, answer] = request.projections!;
  const write = { ...request, projections: [answer, score, state] };
  const results = await Promise.all([store.append(write), store.append(write)]);
  expect(results.map(r => r.status).sort()).toEqual(['committed', 'duplicate']);
  expect(results[0].events).toEqual(results[1].events);
  expect(results[0].events.map(e => e.sequenceNumber)).toEqual([1, 2]);
  await expect(store.append({ ...write, commandId: randomUUID(), firstSequenceNumber: 3 }))
    .rejects.toMatchObject({ code: '23505', table: 'round_answer_projections' });
  expect(await store.readEvents(sessionId)).toEqual(results[0].events);
  const { rows } = await pool.query(
    `SELECT last_sequence_number, score FROM session_projections
      JOIN leaderboard_projections USING(session_id) WHERE session_id=$1`, [sessionId]);
  expect(rows).toEqual([{ last_sequence_number: 2, score: 100 }]);
});

it('rejects a conflicting sequence and keeps the original events', async () => {
  const original = await store.append(batch());
  await expect(store.append(batch(2))).rejects.toBeInstanceOf(SequenceConflictError);
  expect(await store.readEvents(sessionId)).toEqual(original.events);
});

it('rolls back events and earlier projections on a failed answer insert', async () => {
  const request = batch();
  await expect(store.append({ ...request, projections: [
    ...request.projections!,
    { kind: 'answer', teamId, roundNumber: 1, isCorrect: false, pointsEarned: 0 },
  ] })).rejects.toMatchObject({ code: '23505', table: 'round_answer_projections' });
  expect(await store.readEvents(sessionId)).toEqual([]);
  for (const table of ['session_projections', 'leaderboard_projections', 'round_answer_projections']) {
    expect((await pool.query(`SELECT * FROM ${table} WHERE session_id=$1`, [sessionId])).rows).toEqual([]);
  }
});

it('persists immutable snapshots, seeks by sequence and rolls back a duplicate round', async () => {
  const caretaker = new SnapshotCaretaker(store, sessionId);
  const first = new GameMemento(sessionId, 1, 2, { scores: [100] });
  await store.append({ ...batch(), snapshot: first });
  const next = { ...batch(3), projections: [] };
  await expect(store.append({ ...next, snapshot: new GameMemento(sessionId, 1, 4, {}) }))
    .rejects.toMatchObject({ code: '23505', table: 'round_snapshots' });
  expect(await store.readEvents(sessionId, 2)).toEqual([]);
  await store.append(next);
  const second = new GameMemento(sessionId, 2, 4, { scores: [200] });
  await caretaker.save(second);
  expect(await caretaker.getByRound(1)).toEqual(first);
  expect(await caretaker.getByRound(3)).toBeNull();
  expect(await caretaker.findClosestAtOrBefore(1)).toBeNull();
  expect(await caretaker.findClosestAtOrBefore(3)).toEqual(first);
  expect(await caretaker.findClosestAtOrBefore(4)).toEqual(second);
});
