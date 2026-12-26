import { EVENT_STORE, type EventStorePort } from '../src/modules/event-store/event-store.port';
import { ReplayIterator } from '../src/modules/replay-analytics/replay-iterator';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { loadDatabaseUrl, validateConfig } from '../src/config';
import { configureApp } from '../src/main';
import { AuthService } from '../src/modules/sessions/auth.service';
import { GamePipeline } from '../src/modules/transport/game-pipeline';
import { RoundSource, type PlayableRound } from '../src/modules/transport/round-source';

jest.setTimeout(20000);
const schema = 'test_m5_' + randomUUID().replaceAll('-', '');
const url = new URL(loadDatabaseUrl());
url.searchParams.set('options', '-c search_path=' + schema);
let app: INestApplication;
let pool: Pool;
let teacher: string;
let outsider: string;
let address: string;
let created = false;
let now = Date.now();
let pick: jest.SpyInstance;
const sockets: Socket[] = [];
const api = () => request(app.getHttpServer());

const config = validateConfig({ DATABASE_URL: url.href, JWT_SECRET: randomUUID(), LOG_LEVEL: 'silent' });

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.register(config)] }).compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  pool = app.get(Pool);
  await pool.query('CREATE SCHEMA ' + schema);
  created = true;
  expect((await pool.query('SELECT current_schema() AS name')).rows[0].name).toBe(schema);
  await pool.query(readFileSync('db/schema.sql', 'utf8'));
  const { rows } = await pool.query<{ id: string }>(
    "INSERT INTO teachers(email,password_hash,display_name) VALUES ('one','fixture','one'),('two','fixture','two') RETURNING id");
  [teacher, outsider] = rows.map(row => app.get(AuthService).issue({ role: 'TEACHER', sub: row.id }));
  jest.spyOn(app.get(RoundSource), 'now').mockImplementation(() => now);
  // A known question (correct answer: A) keeps scores deterministic.
  const source = app.get(RoundSource);
  pick = jest.spyOn(source, 'pick').mockImplementation(() => source.get('obs-001'));
  await app.listen(0, '127.0.0.1');
  address = await app.getUrl();
});

afterEach(() => {
  for (const socket of sockets.splice(0)) socket.disconnect();
});

afterAll(async () => {
  try {
    if (created) await pool.query('DROP SCHEMA ' + schema + ' CASCADE');
  } finally {
    await app?.close();
  }
});

async function room(): Promise<{ sessionId: string; code: string }> {
  return (await api().post('/api/sessions').auth(teacher, { type: 'bearer' }).expect(201)).body;
}
async function join(code: string, commandId = randomUUID(), teamName = 'Blue'): Promise<{ token: string; teamId: string }> {
  return (await api().post('/api/sessions/' + code + '/join').send({ teamName, commandId }).expect(201)).body;
}
function connect(sessionId: string, token?: string) {
  return new Promise<Socket>((resolve, reject) => {
    const socket = io(address, { auth: { sessionId, token }, transports: ['websocket'], reconnection: false,
      forceNew: true, timeout: 3000 });
    sockets.push(socket);
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}
function send(socket: Socket, name: string, body: object): Promise<unknown> {
  return socket.timeout(4000).emitWithAck(name, body);
}
const sync = (socket: Socket, sessionId: string) => send(socket, 'session:sync', { sessionId, lastSequenceNumber: 0 });
const answerFrom = ({ answerId, answerIds }: PlayableRound['solution']) => answerIds ? { answerIds } : { answerId };
const identity = (sessionId: string) => ({ sessionId, commandId: randomUUID() });
const replay = (id: string, token: string) => api().get('/api/sessions/' + id + '/replay').auth(token, { type: 'bearer' });

it('rejects missing, invalid, expired or cross-session credentials and unauthorized REST replay', async () => {
  const { sessionId, code } = await room();
  const student = await join(code);
  const other = await room();
  const expired = app.get(JwtService).sign({ ...app.get(AuthService).authenticate(teacher) }, { expiresIn: -1 });
  for (const token of [undefined, 'invalid', expired, outsider]) {
    await expect(connect(sessionId, token)).rejects.toThrow('UNAUTHORIZED');
  }
  await expect(connect(other.sessionId, student.token)).rejects.toThrow('UNAUTHORIZED');
  await api().get('/api/sessions/' + sessionId + '/replay').expect(401);
  await replay(sessionId, 'invalid').expect(401);
  await replay(sessionId, expired).expect(401);
  await replay(sessionId, student.token).expect(403);
  await replay(sessionId, outsider).expect(403);
  await replay(randomUUID(), teacher).expect(404);
});

it('reconstructs two live rounds from zero and from persisted checkpoints', async () => {
  const { sessionId, code } = await room();
  const owner = await connect(sessionId, teacher);
  const student = await connect(sessionId, (await join(code)).token);
  for (const roundNumber of [1, 2]) {
    expect(await send(owner, 'command:start_round', identity(sessionId))).toMatchObject({ ok: true });
    expect(await send(student, 'command:submit_answer', {
      ...identity(sessionId), roundNumber, answerId: 'A',
    })).toMatchObject({ ok: true });
    expect(await send(owner, 'command:end_round', {
      ...identity(sessionId), roundNumber, final: roundNumber === 2,
    })).toMatchObject({ ok: true });
  }
  const store = app.get<EventStorePort>(EVENT_STORE);
  const events = await store.readEvents(sessionId);
  expect(events.filter(event => event.type === 'AnswerSubmitted').map(event => event.payload))
    .toMatchObject([{ correct: 1, total: 1 }, { correct: 1, total: 1 }]);
  const snapshots = await store.readSnapshots(sessionId, events.length);
  expect(snapshots.map(s => s.sequenceNumber)).toEqual([5, 10]);
  const { rows: [live] } = await pool.query(
    `SELECT phase, current_round_number AS "currentRoundNumber", last_sequence_number AS "lastSequenceNumber",
      expires_at AS "expiresAt" FROM session_projections WHERE session_id=$1`, [sessionId]);
  const { rows: leaderboard } = await pool.query(
    `SELECT team_id AS "teamId", team_name AS "teamName", score, last_round_delta AS "lastRoundDelta"
     FROM leaderboard_projections WHERE session_id=$1 ORDER BY score DESC, team_id`, [sessionId]);
  const expected = { ...live, leaderboard };
  expect(await sync(owner, sessionId)).toMatchObject({ state: expected });
  for (const checkpoints of [[], snapshots.slice(0, 1), snapshots]) {
    const iterator = new ReplayIterator(sessionId, events, checkpoints);
    for (let i = 0; i < 2; i++) {
      iterator.seek(0);
      expect(iterator.seek(events.length)).toEqual(expected);
      expect(iterator.previous().phase).toBe('ROUND_ENDED');
      expect(iterator.next()).toEqual(expected);
    }
  }
  const history = (await replay(sessionId, teacher).expect(200)).body;
  expect(history.statistics).toEqual({ teamCount: 1, rounds: [
    { roundNumber: 1, submitted: 1, correct: 1, partial: 0 }, { roundNumber: 2, submitted: 1, correct: 1, partial: 0 },
  ] });
  expect(history.events).toHaveLength(10);
  expect(history.snapshots[1].state.leaderboard).toEqual(leaderboard);
});

it('isolates rooms, commits concurrent retries once, ACKs before broadcast and restores sync', async () => {
  const { sessionId, code } = await room();
  const other = await room();
  const isolated = await connect(other.sessionId, (await join(other.code)).token);
  const leaked = jest.fn();
  isolated.onAny(leaked);
  const owner = await connect(sessionId, teacher);
  const events: string[] = [];
  const progress = jest.fn();
  owner.on('event:answer_progress', progress);
  owner.onAny(name => events.push(name));
  const joinId = randomUUID();
  const { token, teamId } = await join(code, joinId);
  await join(code, joinId);
  const student = await connect(sessionId, token);
  const publicEvents: string[] = [];
  const broadcasts: unknown[] = [];
  student.onAny((name, payload) => {
    publicEvents.push(name);
    broadcasts.push(payload);
  });
  const start = identity(sessionId);
  const answer = { ...identity(sessionId), roundNumber: 1, answerId: 'A' };
  const end = { ...identity(sessionId), roundNumber: 1, final: true };
  for (const response of [
    await send(student, 'command:start_round', start),
    await send(student, 'command:end_round', end),
    await send(owner, 'command:submit_answer', answer),
    await sync(student, other.sessionId),
  ]) expect(response).toEqual({ ok: false, error: 'FORBIDDEN' });
  expect(await send(owner, 'command:start_round', { ...start, role: 'TEACHER' })).toMatchObject({ error: 'INVALID_PAYLOAD' });
  const started = jest.fn();
  student.on('event:round_started', started);
  const result = await send(owner, 'command:start_round', start);
  expect(result).toEqual({ ok: true, commandId: start.commandId, lastSequenceNumber: 2 });
  events.push('ack');
  expect(await send(owner, 'command:start_round', start)).toEqual(result);
  await sync(student, sessionId);
  expect(started).toHaveBeenCalledTimes(1);
  expect(started.mock.calls[0][0]).toMatchObject({ expiresAt: now + 30000, options: expect.any(Array) });
  expect(started.mock.calls[0][0]).toMatchObject({ challengeType: 'RICONOSCI_PATTERN', snippet: expect.any(String) });
  for (const key of ['answerId', 'explanation', 'challengeId', 'pattern']) {
    expect(started.mock.calls[0][0]).not.toHaveProperty(key);
  }
  const second = await connect(sessionId, token);
  const results = await Promise.all([student, second].map(s => send(s, 'command:submit_answer', answer)));
  expect(results[0]).toEqual({ ok: true, lastSequenceNumber: 4 });
  expect(results[1]).toEqual(results[0]);
  expect(await send(student, 'command:submit_answer', { ...answer, answerId: 'B' })).toMatchObject({ error: 'COMMAND_CONFLICT' });
  expect(await sync(owner, sessionId)).toMatchObject({ state: { progress: { received: 1, total: 1 } } });
  expect(progress).toHaveBeenCalledWith({ sessionId, roundNumber: 1, received: 1, total: 1 });
  second.disconnect();
  const reconnected = await connect(sessionId, token);
  const current = await sync(reconnected, sessionId);
  expect(JSON.stringify([...broadcasts, ...results, current])).not.toMatch(/"(correct|total)":/);
  expect(current).toMatchObject({ state: { phase: 'ACTIVE', lastSequenceNumber: 4, answered: true } });
  for (const key of ['progress', 'leaderboard', 'answerId', 'explanation', 'challengeId', 'pattern']) expect(current).not.toHaveProperty('state.' + key);
  expect(await send(owner, 'command:end_round', end)).toMatchObject({ ok: true, lastSequenceNumber: 6 });
  expect(await send(student, 'command:submit_answer', answer)).toEqual(results[0]);
  expect(await sync(student, sessionId)).toMatchObject({ state: {
    phase: 'SESSION_FINISHED', podium: [expect.objectContaining({ teamId, score: 100 })],
  } });
  await sync(isolated, other.sessionId);
  expect(leaked).not.toHaveBeenCalled();
  expect(events).toEqual(['event:team_joined', 'ack', 'event:round_started', 'event:answer_progress',
    'event:round_ended', 'event:session_finished']);
  expect(publicEvents).toEqual(['event:round_started', 'event:round_ended', 'event:session_finished']);
  const history = (await replay(sessionId, teacher).expect(200)).body;
  expect(history.events).toHaveLength(6);
  expect(history.snapshots).toHaveLength(1);
  expect(history.snapshots[0].sequenceNumber).toBe(6);
  expect(JSON.stringify(history)).not.toContain(joinId);
});

it('reloads active teams when a committed answer advances the database outside the local FIFO', async () => {
  const { sessionId, code } = await room();
  const owner = await connect(sessionId, teacher);
  const { token, teamId } = await join(code);
  const student = await connect(sessionId, token);
  await send(owner, 'command:start_round', identity(sessionId));
  await sync(owner, sessionId); // Wait for the round-start broadcast and cache population.
  const store = app.get<EventStorePort>(EVENT_STORE);
  await store.append({
    ...identity(sessionId), actorRole: 'STUDENT', actorId: teamId, firstSequenceNumber: 3,
    events: [
      { type: 'AnswerSubmitted', payload: { teamId, roundNumber: 1, answerId: 'A', isCorrect: true } },
      { type: 'ScoreUpdated', payload: { teamId, roundNumber: 1, delta: 100, correctStreak: 1 } },
    ],
    projections: [
      { kind: 'answer', teamId, roundNumber: 1, isCorrect: true, pointsEarned: 100 },
      { kind: 'score', teamId, teamName: 'Blue', delta: 100, correctStreak: 1 },
      { kind: 'session', phase: 'ACTIVE', currentRoundNumber: 1, teamCount: 1, expiresAt: new Date(now + 30000) },
    ],
  });
  const result = await send(student, 'command:submit_answer', { ...identity(sessionId), roundNumber: 1, answerId: 'A' });
  expect(result).toEqual({ ok: false, error: 'ALREADY_ANSWERED' });
  expect(await store.readEvents(sessionId)).toHaveLength(4);
});

it('blocks role and team spoofing and accepts only one answer per team across distinct commands', async () => {
  const { sessionId, code } = await room();
  const owner = await connect(sessionId, teacher);
  const student = await connect(sessionId, (await join(code)).token);
  await send(owner, 'command:start_round', identity(sessionId));
  const answer = { ...identity(sessionId), roundNumber: 1, answerId: 'B' };
  expect(await send(student, 'command:submit_answer', { ...answer, teamId: randomUUID() }))
    .toMatchObject({ error: 'INVALID_PAYLOAD' });
  const responses = await Promise.all([answer, { ...answer, commandId: randomUUID() }]
    .map(body => send(student, 'command:submit_answer', body)));
  expect(responses).toEqual(expect.arrayContaining([
    expect.objectContaining({ ok: true, lastSequenceNumber: 4 }),
    { ok: false, error: 'ALREADY_ANSWERED' },
  ]));
  const state = await sync(student, sessionId);
  expect(state).not.toHaveProperty('state.score');
  expect(state).not.toHaveProperty('state.correct');
  expect(await sync(owner, sessionId)).toMatchObject({ state: { progress: { received: 1 } } });
});

it('emits nothing on expiry or SQL rollback and permits retry after rollback', async () => {
  const { sessionId, code } = await room();
  const student = await connect(sessionId, (await join(code)).token);
  const owner = await connect(sessionId, teacher);
  await send(owner, 'command:start_round', identity(sessionId));
  await sync(owner, sessionId);
  const seen = jest.fn();
  owner.onAny(seen);
  now += 30000;
  expect(await send(student, 'command:submit_answer', { ...identity(sessionId), roundNumber: 1, answerId: 'A' }))
    .toMatchObject({ error: 'ROUND_EXPIRED' });
  const end = { ...identity(sessionId), roundNumber: 1 };
  await pool.query('ALTER TABLE round_snapshots ADD CONSTRAINT force_failure CHECK (false) NOT VALID');
  try {
    expect(await send(owner, 'command:end_round', end)).toEqual({ ok: false, error: 'COMMAND_FAILED' });
    expect(await sync(owner, sessionId)).toMatchObject({ state: { phase: 'ACTIVE', lastSequenceNumber: 2 } });
    expect(seen).not.toHaveBeenCalled();
    expect((await replay(sessionId, teacher).expect(200)).body.events).toHaveLength(2);
  } finally {
    await pool.query('ALTER TABLE round_snapshots DROP CONSTRAINT force_failure');
  }
  expect(await send(owner, 'command:end_round', end)).toMatchObject({ ok: true, lastSequenceNumber: 3 });
  expect(await send(owner, 'command:start_round', identity(sessionId))).toMatchObject({ ok: true, lastSequenceNumber: 4 });
  expect(await sync(student, sessionId)).toMatchObject({ state: { currentRoundNumber: 2, answered: false } });
});

it('plays different catalog questions and recovers the current one from events, not from memory', async () => {
  pick.mockRestore();
  const { sessionId, code } = await room();
  const owner = await connect(sessionId, teacher);
  const student = await connect(sessionId, (await join(code)).token);
  const source = app.get(RoundSource);
  const store = app.get<EventStorePort>(EVENT_STORE);
  const played = new Set<string>();
  for (const roundNumber of [1, 2, 3]) {
    expect(await send(owner, 'command:start_round', identity(sessionId))).toMatchObject({ ok: true });
    const { payload } = (await store.readEvents(sessionId)).findLast(event => event.type === 'RoundStarted')!;
    expect(payload).toMatchObject({ roundNumber,
      challengeVersion: source.get(payload.challengeId as string).challenge.version });
    played.add(payload.challengeId as string);
    const { question, solution } = source.get(payload.challengeId as string);
    expect(await sync(student, sessionId)).toMatchObject({ state: { phase: 'ACTIVE', ...question } });
    // Same effect as a server restart during the round.
    (app.get(GamePipeline) as unknown as { activeTeams: Map<string, unknown> }).activeTeams.clear();
    expect(await send(student, 'command:submit_answer', {
      ...identity(sessionId), roundNumber, ...answerFrom(solution),
    })).toMatchObject({ ok: true });
    expect(await send(owner, 'command:end_round', { ...identity(sessionId), roundNumber })).toMatchObject({ ok: true });
    expect(await sync(student, sessionId)).toMatchObject({ state: {
      ...solution, leaderboard: [expect.objectContaining({ score: 100 * roundNumber })],
    } });
  }
  expect(played.size).toBe(3);
});

it('validates settings and replays configured scores after cache loss without leaking catalog data', async () => {
  const { sessionId, code } = await room();
  const owner = await connect(sessionId, teacher);
  const student = await connect(sessionId, (await join(code)).token);
  const messages: unknown[] = [];
  student.onAny((_, data) => messages.push(data));
  for (const bad of [{ scoringRule: 'FAST' }, { challengeType: null }, { streakBonus: 1 },
    { firstCorrectBonus: 'true' }, { durationMs: 42 }]) {
    expect(await send(owner, 'command:start_round', { ...identity(sessionId), ...bad }))
      .toMatchObject({ error: 'INVALID_PAYLOAD' });
  }
  const store = app.get<EventStorePort>(EVENT_STORE);
  let speedBonus = 0; // Depends on the duration of the question picked for the last round.
  for (const [index, challengeType] of ['RUOLO_CLASSE', 'TROVA_ERRORE', 'RICONOSCI_PATTERN'].entries()) {
    const roundNumber = index + 1;
    const config = { challengeType, scoringRule: ['PARTIAL', 'EXACT', 'SPEED_BONUS'][index],
      streakBonus: true, firstCorrectBonus: true };
    const start = { ...identity(sessionId), ...config };
    expect(await send(owner, 'command:start_round', start)).toMatchObject({ ok: true });
    expect(await send(owner, 'command:start_round', { ...start, streakBonus: false }))
      .toMatchObject({ error: 'COMMAND_CONFLICT' });
    const pipeline = app.get(GamePipeline);
    pipeline['activeTeams'].clear();
    const current = await sync(student, sessionId);
    expect(current).toMatchObject({ state: config });
    messages.push(current);
    const payload = (await store.readEvents(sessionId)).at(-1)!.payload;
    expect(payload).toMatchObject({ ...config, challengeId: expect.any(String),
      challengeVersion: app.get(RoundSource).get(String(payload.challengeId)).challenge.version });
    const { solution, durationMs } = app.get(RoundSource).get(String(payload.challengeId));
    const answer = answerFrom(solution);
    speedBonus = durationMs / 1000;
    const ack = await send(student, 'command:submit_answer', { ...identity(sessionId), roundNumber, ...answer });
    expect(ack).toMatchObject({ ok: true });
    messages.push(ack);
    await send(owner, 'command:end_round', { ...identity(sessionId), roundNumber });
    messages.push(await sync(student, sessionId));
    expect(JSON.stringify(messages)).not.toContain(payload.challengeId);
  }
  const events = await store.readEvents(sessionId);
  const snapshots = await store.readSnapshots(sessionId, events.length);
  for (const checkpoints of [[], snapshots]) {
    expect(new ReplayIterator(sessionId, events, checkpoints).seek(events.length).leaderboard[0].score).toBe(440 + speedBonus);
  }
  messages.push((await replay(sessionId, teacher).expect(200)).body);
  expect(JSON.stringify(messages)).not.toMatch(/challengeId|catalogEntry|commandId|obs-001/);
});

it('recovers remaining and overdue deadlines once and cancels manual and final closures', async () => {
  const source = app.get(RoundSource);
  jest.spyOn(source, 'pick').mockImplementation(() => source.get('obs-001')); // Fixed duration.
  const { sessionId } = await room();
  const owner = await connect(sessionId, teacher);
  const pipeline = app.get(GamePipeline);
  const timers = pipeline['timers'];
  const store = app.get<EventStorePort>(EVENT_STORE);
  for (const roundNumber of [1, 2, 3]) {
    expect(await send(owner, 'command:start_round', identity(sessionId))).toMatchObject({ ok: true });
    expect(timers.has(sessionId)).toBe(true);
    if (roundNumber === 1) {
      now += 29950;
      await pipeline.recoverTimers();
      expect(timers.has(sessionId)).toBe(true);
      const ended = new Promise(resolve => owner.once('event:round_ended', resolve));
      now += 50;
      expect(await ended).toMatchObject({ roundNumber });
    } else {
      if (roundNumber === 2) {
        now += 30001;
        await pipeline.recoverTimers();
      }
      await send(owner, 'command:end_round', { ...identity(sessionId), roundNumber, final: roundNumber === 3 });
      await sync(owner, sessionId);
    }
    expect(timers.has(sessionId)).toBe(false);
    expect(await store.getByRound(sessionId, roundNumber)).toBeTruthy();
  }
  const events = await store.readEvents(sessionId);
  expect(events.filter(e => e.type === 'RoundEnded')).toHaveLength(3);
  expect(events.at(-1)?.type).toBe('SessionFinished');
});

it('restores a configured round on a fresh Nest instance and expires it without a teacher', async () => {
  const { sessionId, code } = await room();
  const owner = await connect(sessionId, teacher);
  const { token } = await join(code);
  const options = { scoringRule: 'SPEED_BONUS', firstCorrectBonus: true };
  expect(await send(owner, 'command:start_round', { ...identity(sessionId), ...options })).toMatchObject({ ok: true });
  const old = app.get(GamePipeline);
  owner.disconnect();
  await app.close();
  expect(old['timers'].size).toBe(0);
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.register(config)] }).compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  pool = app.get(Pool);
  const source = app.get(RoundSource);
  const lookup = jest.spyOn(source, 'get');
  now += 28000;
  jest.spyOn(source, 'now').mockImplementation(() => now);
  await app.init();
  await app.get(GamePipeline).recoverTimers();
  await app.listen(0, '127.0.0.1');
  address = await app.getUrl();
  const student = await connect(sessionId, token);
  expect(await sync(student, sessionId)).toMatchObject({ state: options });
  const store = app.get<EventStorePort>(EVENT_STORE);
  const entry = (await store.readEvents(sessionId)).at(-1)!.payload.catalogEntry as { rispostaCorrettaId: string };
  const ended = new Promise(resolve => student.once('event:round_ended', resolve));
  expect(await send(student, 'command:submit_answer', {
    ...identity(sessionId), roundNumber: 1, answerId: entry.rispostaCorrettaId,
  })).toMatchObject({ ok: true });
  now += 2000;
  expect(await ended).toMatchObject({ leaderboard: [expect.objectContaining({ score: 132 })] });
  expect(lookup).not.toHaveBeenCalled();
});

it('plays a multiple-answer question with partial credit, sync and replay', async () => {
  const source = app.get(RoundSource);
  jest.spyOn(source, 'pick').mockImplementation(() => source.get('mul-001')); // Solutions: A and C.
  const { sessionId, code } = await room();
  const owner = await connect(sessionId, teacher);
  const [full, half] = [await join(code), await join(code, randomUUID(), 'Red')];
  const first = await connect(sessionId, full.token);
  const second = await connect(sessionId, half.token);
  const before: unknown[] = [];
  first.onAny((_, data) => before.push(data));
  const started = new Promise(resolve => first.once('event:round_started', resolve));
  const bonuses = { scoringRule: 'PARTIAL', streakBonus: true, firstCorrectBonus: true };
  expect(await send(owner, 'command:start_round', { ...identity(sessionId), ...bonuses })).toMatchObject({ ok: true });
  expect(await started).toMatchObject({ answerMode: 'MULTIPLE', expiresAt: now + 45000 });
  const active = await sync(first, sessionId);
  expect(active).toMatchObject({ state: { answerMode: 'MULTIPLE' } });

  const base = { ...identity(sessionId), roundNumber: 1 };
  for (const bad of [{}, { answerIds: [] }, { answerIds: ['A', 'A'] }, { answerIds: null }, { answerIds: 'A' },
    { answerId: 'A', answerIds: ['A'] }]) {
    expect(await send(second, 'command:submit_answer', { ...base, ...bad })).toMatchObject({ error: 'INVALID_PAYLOAD' });
  }
  for (const bad of [{ answerId: 'A' }, { answerIds: ['A', 'Z'] }]) {
    expect(await send(second, 'command:submit_answer', { ...base, ...bad })).toMatchObject({ error: 'INVALID_ANSWER' });
  }
  expect(await send(second, 'command:submit_answer', { ...base, answerIds: ['C'] })).toMatchObject({ ok: true });
  const answer = { ...identity(sessionId), roundNumber: 1, answerIds: ['C', 'A'] };
  const accepted = await send(first, 'command:submit_answer', answer);
  expect(accepted).toMatchObject({ ok: true });
  expect(await send(first, 'command:submit_answer', { ...answer, answerIds: ['A', 'C'] })).toEqual(accepted);
  expect(await send(first, 'command:submit_answer', { ...answer, answerIds: ['A'] })).toMatchObject({ error: 'COMMAND_CONFLICT' });
  expect(JSON.stringify([...before, active, accepted])).not.toMatch(/answerIds|risposteCorretteIds|explanation|mul-001/);

  const ended = new Promise(resolve => first.once('event:round_ended', resolve));
  expect(await send(owner, 'command:end_round', { ...identity(sessionId), roundNumber: 1 })).toMatchObject({ ok: true });
  const solution = { answerIds: ['A', 'C'], leaderboard: [
    expect.objectContaining({ teamId: full.teamId, score: 130 }), expect.objectContaining({ teamId: half.teamId, score: 50 }),
  ] };
  expect(await ended).toMatchObject(solution);
  expect(await sync(second, sessionId)).toMatchObject({ state: solution });
  const { body } = await replay(sessionId, teacher).expect(200);
  expect(body.statistics.rounds).toEqual([{ roundNumber: 1, submitted: 2, correct: 1, partial: 1 }]);
  expect(body.events.filter((event: { type: string }) => event.type === 'AnswerSubmitted')).toMatchObject([
    { payload: { answerIds: ['C'], isCorrect: false, correct: 1, total: 2 } },
    { payload: { answerIds: ['A', 'C'], isCorrect: true, correct: 2, total: 2 } },
  ]);
});
