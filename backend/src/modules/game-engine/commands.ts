import type { RoundDetails } from './events';
import { DomainError, type GameCommand as CommandIdentity } from '../../shared/domain';
import type { Challenge, Selection } from './challenge';
import type { Game } from './game';
import type { ScoringStrategy } from './scoring';

abstract class Command implements CommandIdentity {
  readonly commandId: string;
  readonly sessionId: string;

  constructor(identity: CommandIdentity) {
    if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(identity.commandId)) {
      throw new DomainError('INVALID_COMMAND_ID', 'Expected a UUID v4');
    }
    this.commandId = identity.commandId;
    this.sessionId = identity.sessionId;
  }

  execute(this: GameCommand, game: Game) {
    return game.decide(this);
  }
}

export class StartRoundCommand extends Command {
  readonly action = 'start';
  constructor(identity: CommandIdentity, readonly challenge: Challenge,
    readonly durationMs: number, readonly strategy?: ScoringStrategy, readonly details?: RoundDetails) {
    super(identity);
  }
}

export class SubmitAnswerCommand extends Command {
  readonly action = 'submit';
  constructor(identity: CommandIdentity, readonly roundNumber: number,
    readonly teamId: string, readonly selection: Selection) {
    super(identity);
  }
}

export class EndRoundCommand extends Command {
  readonly action = 'end';
  constructor(identity: CommandIdentity, readonly roundNumber: number, readonly final = false) {
    super(identity);
  }
}

// The server stamps commands at execution time, after waiting in the session queue.
export type GameCommand = StartRoundCommand | SubmitAnswerCommand | EndRoundCommand;
type Stamp<T> = T extends GameCommand ? Omit<T, 'execute'> & { readonly timestamp: number } : never;
export type TimedCommand = Stamp<GameCommand>;
