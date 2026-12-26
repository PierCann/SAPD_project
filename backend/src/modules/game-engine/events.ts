import type { DomainEvent } from '../../shared/domain';
import type { ChallengeData } from '../../shared/challenge-data';
import type { Settings } from './scoring';

type JsonShape<T> = T extends object ? { [K in keyof T]: JsonShape<T[K]> } : T;
export interface RoundDetails extends Settings {
  challengeType: ChallengeData['tipo'];
  requestedType?: ChallengeData['tipo'];
  catalogEntry: JsonShape<ChallengeData>;
}

type EventOf<Name extends string, Payload> = DomainEvent & {
  readonly type: Name;
  readonly payload: Readonly<Payload>;
};

export type TeamJoined = EventOf<'TeamJoined', { teamId: string; teamName: string }>;
export type RoundStarted = EventOf<'RoundStarted', Partial<RoundDetails> & {
  roundNumber: number; challengeId: string; challengeVersion?: number; expiresAt: number;
}>;
export type AnswerSubmitted = EventOf<'AnswerSubmitted', {
  roundNumber: number; teamId: string; isCorrect: boolean;
  answerId?: string; answerIds?: readonly string[]; // Only one, depending on the answer mode.
  correct?: number; total?: number;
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
