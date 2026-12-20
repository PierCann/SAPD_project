import { DomainError, type DomainEvent, type GameCommand, type Role } from '../../shared/domain';
import type { GameMemento, JsonObject } from './game-memento';

export const EVENT_STORE = Symbol('EventStorePort');

export interface EventData {
  readonly type: string;
  readonly payload: JsonObject;
}

export interface StoredEvent extends DomainEvent, GameCommand, EventData {
  readonly id: string;
  readonly sequenceNumber: number;
  readonly actorRole: Role;
  readonly actorId: string;
  readonly occurredAt: Date;
}

export type ProjectionUpdate =
  | { kind: 'phase'; phase: string; roundNumber: number }
  | { kind: 'session'; phase: string; currentRoundNumber: number; teamCount: number; expiresAt: Date | null }
  | { kind: 'score'; teamId: string; teamName: string; delta: number; correctStreak: number }
  | { kind: 'answer'; teamId: string; roundNumber: number; isCorrect: boolean; pointsEarned: number };

export interface AppendRequest extends GameCommand {
  readonly actorRole: Role;
  readonly actorId: string;
  readonly firstSequenceNumber: number;
  readonly events: readonly [EventData, ...EventData[]];
  readonly projections?: readonly ProjectionUpdate[];
  readonly snapshot?: GameMemento;
}

export type AppendResult = {
  status: 'committed' | 'duplicate';
  events: readonly StoredEvent[];
};

export class SequenceConflictError extends DomainError {
  constructor() {
    super('SEQUENCE_CONFLICT', 'Session sequence number already in use');
  }
}

export interface EventStorePort {
  readSnapshots(sessionId: string, through: number): Promise<GameMemento[]>;
  append(request: AppendRequest): Promise<AppendResult>;
  readEvents(sessionId: string, afterSequenceNumber?: number): Promise<StoredEvent[]>;
  saveSnapshot(snapshot: GameMemento): Promise<void>;
  getByRound(sessionId: string, roundNumber: number): Promise<GameMemento | null>;
  findClosestAtOrBefore(sessionId: string, sequenceNumber: number): Promise<GameMemento | null>;
}
