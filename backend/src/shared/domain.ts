export type Role = 'TEACHER' | 'STUDENT';

export interface GameCommand {
  readonly commandId: string;
  readonly sessionId: string;
}

export interface DomainEvent {
  readonly sessionId: string;
  readonly type: string;
}

export class DomainError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = new.target.name;
  }
}
