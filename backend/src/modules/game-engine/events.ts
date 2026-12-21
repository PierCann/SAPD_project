import type { DomainEvent } from '../../shared/domain';

type EventOf<Name extends string, Payload> = DomainEvent & {
  readonly type: Name;
  readonly payload: Readonly<Payload>;
};

export type TeamJoined = EventOf<'TeamJoined', { teamId: string; teamName: string }>;
export type RoundStarted = EventOf<'RoundStarted', {
  roundNumber: number; challengeId: string; challengeVersion?: number; expiresAt: number;
}>;
export type AnswerSubmitted = EventOf<'AnswerSubmitted', {
  roundNumber: number; teamId: string; answerId: string; isCorrect: boolean;
}>;
export type ScoreUpdated = EventOf<'ScoreUpdated', {
  roundNumber: number; teamId: string; delta: number; correctStreak: number;
}>;
export type RoundEnded = EventOf<'RoundEnded', { roundNumber: number }>;
export type SessionFinished = EventOf<'SessionFinished', { roundNumber: number }>;

export type GameEvent = TeamJoined | RoundStarted | AnswerSubmitted | ScoreUpdated | RoundEnded | SessionFinished;

export interface GameObserver {
  notify(event: GameEvent): void;
}

export interface GameSubject {
  addObserver(observer: GameObserver): void;
  removeObserver(observer: GameObserver): void;
  notifyAll(event: GameEvent): void;
}
