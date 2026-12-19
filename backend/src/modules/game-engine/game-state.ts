import { DomainError } from '../../shared/domain';

export type Action = 'join' | 'start' | 'submit' | 'end' | 'finish';

export abstract class GameState {
  abstract readonly phase: 'LOBBY' | 'ACTIVE' | 'ROUND_ENDED' | 'SESSION_FINISHED';

  next(action: Action): GameState {
    throw new DomainError('INVALID_TRANSITION', 'Cannot ' + action + ' in ' + this.phase);
  }
}

export class LobbyState extends GameState {
  readonly phase = 'LOBBY';
  override next(action: Action): GameState {
    if (action === 'join') return this;
    if (action === 'start') return new ActiveRoundState();
    return super.next(action);
  }
}

export class ActiveRoundState extends GameState {
  readonly phase = 'ACTIVE';
  override next(action: Action): GameState {
    if (action === 'submit') return this;
    if (action === 'end') return new RoundEndedState();
    if (action === 'finish') return new SessionFinishedState();
    return super.next(action);
  }
}

export class RoundEndedState extends GameState {
  readonly phase = 'ROUND_ENDED';
  override next(action: Action): GameState {
    if (action === 'start') return new ActiveRoundState();
    return super.next(action);
  }
}

export class SessionFinishedState extends GameState {
  readonly phase = 'SESSION_FINISHED';
}
