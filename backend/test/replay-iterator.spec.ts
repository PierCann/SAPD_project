import { calculateReplayStatistics } from '../src/modules/replay-analytics/replay-statistics';
import { GameMemento } from '../src/modules/event-store/game-memento';
import { ReplayIterator } from '../src/modules/replay-analytics/replay-iterator';

const facts: { type: string; payload: Record<string, string | number | boolean> }[] = [
  { type: 'TeamJoined', payload: { teamId: 't', teamName: 'Blue' } },
  { type: 'RoundStarted', payload: { roundNumber: 1, expiresAt: 123 } },
  { type: 'AnswerSubmitted', payload: { roundNumber: 1, teamId: 't', isCorrect: true } },
  { type: 'ScoreUpdated', payload: { teamId: 't', delta: 130 } },
  { type: 'RoundEnded', payload: { roundNumber: 1 } },
  { type: 'RoundStarted', payload: { roundNumber: 2, expiresAt: 456 } },
];
const events = facts.map((event, i) => ({ ...event, sessionId: 's', sequenceNumber: i + 1 }));

it('clamps both ends, including empty and lobby-only streams', () => {
  for (const stream of [[], events.slice(0, 1)]) {
    const replay = new ReplayIterator('s', stream);
    const zero = replay.seek(0);
    expect(replay.previous()).toEqual(zero);
    expect(replay.seek(-10)).toEqual(zero);
    expect(replay.hasNext()).toBe(Boolean(stream.length));
    const end = replay.seek(999);
    expect(end).toMatchObject({ phase: 'LOBBY', lastSequenceNumber: stream.length });
    expect(replay.next()).toEqual(end);
    expect(replay.hasNext()).toBe(false);
    expect(() => replay.seek(1.5)).toThrow(RangeError);
  }
});

it('steps between events of one command without exposing mutable cursor state', () => {
  const replay = new ReplayIterator('s', events);
  const answer = replay.seek(3);
  expect(answer.leaderboard[0].score).toBe(0);
  expect(replay.next().leaderboard[0].score).toBe(130);
  expect(replay.previous()).toEqual(answer);
  replay.next().leaderboard.pop();
  expect(replay.next().leaderboard[0].score).toBe(130);
  expect(replay.seek(2).expiresAt).toBe(123);
});

it('skips the prefix covered by the closest memento and rejects invalid streams', () => {
  const state = new ReplayIterator('s', events).seek(5);
  const snapshot = new GameMemento('s', 1, 5, { ...state });
  const prefix = { ...events[0], type: 'unreadable' };
  const replay = new ReplayIterator('s', [prefix, ...events.slice(1)], [snapshot]);
  expect(replay.seek(6)).toEqual(new ReplayIterator('s', events).seek(6));
  expect(replay.previous()).toEqual(state);
  expect(() => replay.seek(4)).toThrow();
  expect(() => new ReplayIterator('s', events.slice(1))).toThrow();
  expect(() => new ReplayIterator('other', [], [snapshot])).toThrow();
});

it('uses stored deltas for mixed legacy and fractional answers', () => {
  const stream = [...events,
    { sessionId: 's', sequenceNumber: 7, type: 'AnswerSubmitted',
      payload: { roundNumber: 2, teamId: 't', isCorrect: false, correct: 1, total: 2 } },
    { sessionId: 's', sequenceNumber: 8, type: 'ScoreUpdated', payload: { teamId: 't', delta: 0 } },
  ];
  const replay = new ReplayIterator('s', stream);
  const state = replay.seek(8);
  expect(state.leaderboard[0].score).toBe(130);
  expect(calculateReplayStatistics(stream, state)).toEqual({ teamCount: 1, rounds: [
    { roundNumber: 1, submitted: 1, correct: 1, partial: 0 },
    { roundNumber: 2, submitted: 1, correct: 0, partial: 1 },
  ] });
});
