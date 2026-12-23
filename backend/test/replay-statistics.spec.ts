import { calculateReplayStatistics } from '../src/modules/replay-analytics/replay-statistics';

const state = { leaderboard: [] };
const start = { type: 'RoundStarted', payload: { roundNumber: 1 } };
const answer = (isCorrect: boolean, counts: Record<string, number> = {}) => ({
  type: 'AnswerSubmitted', payload: { roundNumber: 1, isCorrect, ...counts },
});

it('handles empty streams and unanswered rounds', () => {
  expect(calculateReplayStatistics([], state)).toEqual({ teamCount: 0, rounds: [] });
  expect(calculateReplayStatistics([start], state).rounds).toEqual([
    { roundNumber: 1, submitted: 0, correct: 0, partial: 0 },
  ]);
});

it('counts legacy and new answers without changing events or double counting', () => {
  const events = [
    start, answer(true), answer(false), answer(true, { correct: 2, total: 2 }),
    answer(false, { correct: 1, total: 2 }), answer(false, { correct: 0, total: 2 }),
    answer(true, { correct: 1, total: 2 }),
  ];
  const before = structuredClone(events);
  expect(calculateReplayStatistics(events, state).rounds).toEqual([
    { roundNumber: 1, submitted: 6, correct: 3, partial: 1 },
  ]);
  expect(events).toEqual(before);
});

it('ignores incomplete, non-finite and out-of-range counts', () => {
  const events = [start, answer(false, { correct: 1 }), answer(false, { correct: NaN, total: 2 }),
    answer(false, { correct: 1, total: Infinity }), answer(false, { correct: 2, total: 2 }),
    answer(false, { correct: -1, total: 2 })];
  expect(calculateReplayStatistics(events, state).rounds[0].partial).toBe(0);
  expect(() => calculateReplayStatistics([answer(false)], state)).toThrow('Invalid answer round');
});
