import { Injectable } from '@nestjs/common';
import { DomainError } from '../../shared/domain';
import type { Challenge } from '../game-engine/challenge';

// Replace this server-side provider when the catalog contract is available.
@Injectable()
export class RoundSource {
  readonly durationMs = 30000;
  readonly question = {
    question: 'Quale pattern notifica gli iscritti a un cambiamento?',
    snippet: 'for (const listener of listeners) listener.notify(event);',
    options: [{ id: 'a', text: 'Observer' }, { id: 'b', text: 'Adapter' }],
  };
  readonly solution = {
    answerId: 'a', explanation: 'Observer consente al soggetto di notificare gli osservatori registrati.',
  };
  readonly challenge: Challenge = {
    id: 'observer-notify-v1',
    evaluate: id => {
      if (!this.question.options.some(option => option.id === id)) {
        throw new DomainError('INVALID_ANSWER', 'Unknown option');
      }
      return { correct: Number(id === this.solution.answerId), total: 1 };
    },
  };

  now() { return Date.now(); }
}
