import { randomUUID } from 'node:crypto';
import { DomainError } from '../src/shared/domain';
import type { AppendRequest } from '../src/modules/event-store/event-store.port';
import {
  StartRoundCommand, EndRoundCommand, SubmitAnswerCommand, type GameCommand,
} from '../src/modules/game-engine/commands';
import { Game } from '../src/modules/game-engine/game';
import type { TeamJoined, GameEvent } from '../src/modules/game-engine/events';
import {
  LobbyState, ActiveRoundState, RoundEndedState, SessionFinishedState, type Action,
} from '../src/modules/game-engine/game-state';
import { FirstCorrectBonusDecorator, SpeedBonusScoring, StreakBonusDecorator } from '../src/modules/game-engine/scoring';
import { SessionQueue } from '../src/modules/game-engine/session-queue';

const actions: Action[] = ['join', 'start', 'submit', 'end', 'finish'];
const cases = [
  { state: new LobbyState(), targets: ['LOBBY', 'ACTIVE', null, null, null] },
  { state: new ActiveRoundState(), targets: [null, null, 'ACTIVE', 'ROUND_ENDED', 'SESSION_FINISHED'] },
  { state: new RoundEndedState(), targets: [null, 'ACTIVE', null, null, null] },
  { state: new SessionFinishedState(), targets: [null, null, null, null, null] },
];
describe.each(cases)('$state.phase', ({ state, targets }) => {
  it.each(actions)('%s', action => {
    const target = targets[actions.indexOf(action)];
    if (target) expect(state.next(action).phase).toBe(target);
    else expect(() => state.next(action)).toThrow(expect.objectContaining({ code: 'INVALID_TRANSITION' }));
  });
});

const sessionId = randomUUID();
const identity = () => ({ sessionId, commandId: randomUUID() });
const challenge = {
  id: 'pattern',
  evaluate: (id: string) => ({ correct: Number(id === 'yes'), total: 1 }),
};
const bonuses = new FirstCorrectBonusDecorator(new StreakBonusDecorator(new SpeedBonusScoring()));
const start = () => new StartRoundCommand(identity(), challenge, 5000, bonuses);
const submit = (team = 'A', id = 'yes', round = game.roundNumber) =>
  new SubmitAnswerCommand(identity(), round, team, id);
const end = (final = false) => new EndRoundCommand(identity(), game.roundNumber, final);
const joined = (teamId: string): TeamJoined => ({
  sessionId, type: 'TeamJoined', payload: { teamId, teamName: teamId },
});
let game: Game;
let now: number;
let observed: GameEvent[];

function execute(command: GameCommand) {
  const decision = command.execute(game);
  const events: AppendRequest['events'] = decision.events;
  decision.apply();
  for (const event of decision.events) game.notifyAll(event);
  return events;
}

beforeEach(() => {
  now = 1000;
  observed = [];
  game = new Game(sessionId, () => now);
  game.addObserver({ notify: event => observed.push(event) });
  game.applyTeamJoined(joined('A'));
  game.applyTeamJoined(joined('B'));
});

it('separates decision, application and notification and rejects stale applications', () => {
  const observer = { notify: jest.fn() };
  game.addObserver(observer);
  game.addObserver(observer);
  game.notifyAll(joined('A'));
  game.removeObserver(observer);
  const decision = start().execute(game);
  expect(decision.command.timestamp).toBe(now);
  expect(game.phase).toBe('LOBBY');
  expect(game.expiresAt).toBeNull();
  decision.apply();
  expect(game.phase).toBe('ACTIVE');
  expect(game.expiresAt).toBe(6000);
  expect(observed).toHaveLength(1);
  expect(() => decision.apply()).toThrow(DomainError);
  game.notifyAll(decision.events[0]);
  execute(submit());
  execute(end(true));
  expect(game.phase).toBe('SESSION_FINISHED');
  expect(game.expiresAt).toBeNull();
  expect(observer.notify).toHaveBeenCalledTimes(1);
  expect(observed.map(e => e.type)).toEqual([
    'TeamJoined', 'RoundStarted', 'AnswerSubmitted', 'ScoreUpdated', 'RoundEnded', 'SessionFinished',
  ]);
  expect(() => execute(start())).toThrow(DomainError);
  expect(observed).toHaveLength(6);
});

it('rejects invalid commands without changing the game or notifying observers', () => {
  expect(() => new EndRoundCommand({ sessionId, commandId: 'invalid' }, 1)).toThrow(DomainError);
  expect(() => execute(new StartRoundCommand(identity(), challenge, 0))).toThrow(DomainError);
  expect(() => execute(new StartRoundCommand({ ...identity(), sessionId: 'other' }, challenge, 1))).toThrow(DomainError);
  expect(() => execute(submit())).toThrow(DomainError);
  expect(observed).toEqual([]);
  execute(start());
  expect(() => game.applyTeamJoined(joined('C'))).toThrow(DomainError);
  expect(() => execute(submit('C'))).toThrow(DomainError);
  expect(() => execute(submit('A', 'yes', 2))).toThrow(DomainError);
  expect(() => execute(new EndRoundCommand(identity(), 2))).toThrow(DomainError);
  expect(() => execute(start())).toThrow(DomainError);
  expect(observed).toHaveLength(1);
  execute(submit());
  expect(() => execute(submit())).toThrow(DomainError);
  expect(observed).toHaveLength(3);
  expect(game.roundNumber).toBe(1);
});

it.each([6000, 6001])('checks server time at dequeue even for a forged timestamp (%i)', async time => {
  const queue = new SessionQueue();
  execute(start());
  const early = Object.assign(submit(), { timestamp: 1001 });
  const wait = queue.run(sessionId, () => { now = time; });
  const result = queue.run(sessionId, () => execute(early));
  await wait;
  await expect(result).rejects.toMatchObject({ code: 'ROUND_EXPIRED' });
  expect(observed).toHaveLength(1);
  expect(game.phase).toBe('ACTIVE');
  expect(game.expiresAt).toBe(6000);
  execute(end());
  expect(game.phase).toBe('ROUND_ENDED');
});

it('accepts the last millisecond and ignores an uncommitted answer', () => {
  execute(start());
  now = 5999;
  submit().execute(game);
  expect(execute(submit())[1].payload).toMatchObject({ delta: 130, correctStreak: 1 });
});

it('assigns the first bonus once per round and breaks streaks on wrong or missing answers', () => {
  for (let round = 1; round <= 3; round++) {
    execute(start());
    expect(execute(submit())[1].payload).toMatchObject({ delta: round === 3 ? 185 : 135, correctStreak: round });
    expect(execute(submit('B'))[1].payload).toMatchObject({ delta: round === 3 ? 155 : 105 });
    execute(end());
  }
  execute(start());
  expect(execute(submit('A', 'no'))[1].payload).toMatchObject({ delta: 0, correctStreak: 0 });
  execute(end());
  execute(start());
  expect(execute(submit('B'))[1].payload).toMatchObject({ delta: 135, correctStreak: 1 });
  expect(execute(submit())[1].payload).toMatchObject({ delta: 105, correctStreak: 1 });
});

it('records fractional evaluation even when the scoring rule awards zero', () => {
  execute(new StartRoundCommand(identity(), {
    id: 'fraction', evaluate: () => ({ correct: 1, total: 2 }),
  }, 5000, bonuses));
  expect(execute(submit())).toMatchObject([
    { type: 'AnswerSubmitted', payload: { isCorrect: false, correct: 1, total: 2 } },
    { type: 'ScoreUpdated', payload: { delta: 0, correctStreak: 0 } },
  ]);
});
