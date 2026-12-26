import { DomainError } from '../../shared/domain';
import type { GameCommand, TimedCommand } from './commands';
import type { GameEvent, GameObserver, GameSubject, TeamJoined } from './events';
import { ActiveRoundState, LobbyState, RoundEndedState, SessionFinishedState, type GameState } from './game-state';
import { isCorrect, Round } from './scoring';
import type { Challenge } from './challenge';

interface ActiveRound {
  challenge: Challenge;
  round: Round;
  expiresAt: number;
  hasCorrect: boolean;
}

export interface Decision {
  readonly command: TimedCommand;
  readonly events: readonly [GameEvent, ...GameEvent[]];
  apply(): void;
}

export class Game implements GameSubject {
  private state: GameState = new LobbyState();
  private revision = 0;
  private number = 0;
  private active?: ActiveRound;
  private readonly teams = new Map<string, { lastRound: number; streak: number }>();
  private readonly observers = new Set<GameObserver>();

  constructor(readonly sessionId: string, private readonly clock: () => number = Date.now) {}

  // Restore committed facts without executing old commands or recalculating points.
  static restore(id: string, state: {
    phase: string; currentRoundNumber: number; expiresAt: Date | null;
  }, teams: readonly {
    teamId: string; correctStreak: number; answered: boolean; correct: boolean;
  }[], challenge: Challenge | undefined, clock: () => number, round = new Round()) {
    const game = new Game(id, clock);
    game.number = state.currentRoundNumber;
    switch (state.phase) {
      case 'LOBBY': break;
      case 'ACTIVE':
        if (!state.expiresAt) throw new DomainError('INVALID_STATE', 'Missing deadline');
        if (!challenge) throw new DomainError('INVALID_STATE', 'Missing challenge');
        game.state = new ActiveRoundState();
        game.active = { challenge, round, expiresAt: state.expiresAt.getTime(),
          hasCorrect: teams.some(team => team.correct) };
        break;
      case 'ROUND_ENDED': game.state = new RoundEndedState(); break;
      case 'SESSION_FINISHED': game.state = new SessionFinishedState(); break;
      default: throw new DomainError('INVALID_STATE', 'Invalid phase');
    }
    for (const team of teams) {
      const lastRound = game.active && !team.answered ? game.number - 1 : game.number;
      game.teams.set(team.teamId, { lastRound, streak: team.correctStreak });
    }
    return game;
  }

  get phase() { return this.state.phase; }
  get roundNumber() { return this.number; }
  get expiresAt() { return this.active?.expiresAt ?? null; }

  addObserver(observer: GameObserver) { this.observers.add(observer); }
  removeObserver(observer: GameObserver) { this.observers.delete(observer); }

  notifyAll(event: GameEvent) {
    this.checkSession(event.sessionId);
    for (const observer of this.observers) observer.notify(event);
  }

  private checkSession(id: string) {
    if (id !== this.sessionId) throw new DomainError('SESSION_MISMATCH', 'Wrong session');
  }

  // M3 already committed TeamJoined. Loading it must not write or broadcast it again.
  applyTeamJoined(event: TeamJoined) {
    this.checkSession(event.sessionId);
    this.state.next('join');
    const { teamId } = event.payload;
    if (this.teams.has(teamId)) return;
    this.teams.set(teamId, { lastRound: 0, streak: 0 });
    this.revision++;
  }

  // Execute inside SessionQueue. Apply only after commit, notify in order after ACK.
  decide(input: GameCommand): Decision {
    this.checkSession(input.sessionId);
    const command: TimedCommand = { ...input, timestamp: this.clock() };
    const { sessionId, timestamp } = command;
    if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
      throw new DomainError('INVALID_CLOCK', 'Invalid server timestamp');
    }
    const next = this.state.next(command.action === 'end' && command.final ? 'finish' : command.action);
    const revision = this.revision;
    const decide = (events: Decision['events'], update: () => void): Decision => {
      for (const event of events) {
        Object.freeze(event.payload);
        Object.freeze(event);
      }
      return {
        command: Object.freeze(command),
        events: Object.freeze(events),
        apply: () => {
          if (revision !== this.revision) throw new DomainError('STALE_DECISION', 'Game already changed');
          update();
          this.state = next;
          this.revision++;
        },
      };
    };

    if (command.action === 'start') {
      const { challenge, durationMs, strategy } = command;
      const expiresAt = timestamp + durationMs;
      if (!Number.isSafeInteger(durationMs) || durationMs <= 0 || !Number.isSafeInteger(expiresAt)) {
        throw new DomainError('INVALID_DURATION', 'Expected positive milliseconds');
      }
      const roundNumber = this.number + 1;
      return decide([{ sessionId, type: 'RoundStarted',
        payload: { ...command.details, roundNumber, challengeId: challenge.id,
          ...(challenge.version !== undefined && { challengeVersion: challenge.version }), expiresAt } }], () => {
        this.number = roundNumber;
        this.active = { challenge, round: new Round(strategy), expiresAt, hasCorrect: false };
      });
    }

    const { roundNumber } = command;
    const active = this.active;
    if (!active || roundNumber !== this.number) throw new DomainError('WRONG_ROUND', 'Wrong round');
    if (command.action === 'end') {
      const events: [GameEvent, ...GameEvent[]] = [{ sessionId, type: 'RoundEnded', payload: { roundNumber } }];
      if (command.final) events.push({ sessionId, type: 'SessionFinished', payload: { roundNumber } });
      return decide(events, () => { this.active = undefined; });
    }

    if (timestamp >= active.expiresAt) throw new DomainError('ROUND_EXPIRED', 'Answer window closed');
    const { teamId, selection } = command;
    const team = this.teams.get(teamId);
    if (!team) throw new DomainError('UNKNOWN_TEAM', 'Team not registered');
    if (team.lastRound === roundNumber) throw new DomainError('ALREADY_ANSWERED', 'Answer already accepted');
    const evaluation = active.challenge.evaluate(selection);
    const correct = isCorrect(evaluation);
    const previous = team.lastRound === roundNumber - 1 ? team.streak : 0;
    const correctStreak = correct ? previous + 1 : 0;
    const delta = active.round.score({
      ...evaluation, correctStreak, firstCorrect: correct && !active.hasCorrect,
    }, (active.expiresAt - timestamp) / 1000);

    return decide([
      { sessionId, type: 'AnswerSubmitted', payload: {
        roundNumber, teamId, ...(typeof selection === 'string' ? { answerId: selection } : { answerIds: selection }),
        isCorrect: correct, correct: evaluation.correct, total: evaluation.total,
      } },
      { sessionId, type: 'ScoreUpdated', payload: { roundNumber, teamId, delta, correctStreak } },
    ], () => {
      team.lastRound = roundNumber;
      team.streak = correctStreak;
      active.hasCorrect ||= correct;
    });
  }
}
