import { settings, type Settings } from '../game-engine/scoring';
import type { RoundStarted } from '../game-engine/events';
import { Inject, Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { DomainError } from '../../shared/domain';
import type { AnswerMode, ChallengeData } from '../../shared/challenge-data';
import { CHALLENGE_CATALOG, type ChallengeCatalogPort } from '../game-engine/catalogo/challenge-catalog.port';
import type { Challenge } from '../game-engine/challenge';
import { challengeFactories } from '../game-engine/challenge-factories';

// Challenge stays on the server. Question is public, solution only after the round.
export interface PlayableRound {
  readonly catalogEntry: ChallengeData;
  readonly settings: Settings;
  readonly challenge: Challenge;
  readonly durationMs: number;
  readonly question: {
    challengeType: ChallengeData['tipo']; answerMode: AnswerMode; question: string; snippet: string | null; options: { id: string; text: string }[];
  };
  readonly solution: { answerId?: string; answerIds?: readonly string[]; explanation: string };
}

@Injectable()
export class RoundSource {
  constructor(@Inject(CHALLENGE_CATALOG) private readonly catalog: ChallengeCatalogPort) {}

  // Pick a question not used in this session. Once all are used, avoid only the last one.
  pick(played: readonly string[], tipo?: ChallengeData['tipo']): PlayableRound {
    const all = this.catalog.list({ tipo });
    const unused = all.filter(({ id }) => !played.includes(id));
    const candidates = unused.length ? unused : all.length === 1 ? all : all.filter(({ id }) => id !== played.at(-1));
    if (!candidates.length) throw new DomainError('EMPTY_CATALOG', 'No challenge available');
    return this.build(candidates[randomInt(candidates.length)]);
  }

  get(id: string): PlayableRound {
    const question = this.catalog.findById(id);
    if (!question) throw new DomainError('UNKNOWN_CHALLENGE', 'Challenge missing from catalog');
    return this.build(question);
  }

  restore(payload: RoundStarted['payload']) {
    const round = payload.catalogEntry ? this.build(payload.catalogEntry) : this.get(payload.challengeId);
    if (round.challenge.id !== payload.challengeId ||
        (payload.challengeVersion !== undefined && round.challenge.version !== payload.challengeVersion)) {
      throw new DomainError('UNKNOWN_CHALLENGE', 'Catalog revision unavailable');
    }
    return { ...round, settings: settings(payload) };
  }

  // Never expose id or pattern: both reveal the answer (e.g. "obs-001").
  private build(source: ChallengeData): PlayableRound {
    const multiple = source.answerMode === 'MULTIPLE';
    return {
      catalogEntry: source, settings: settings({}),
      challenge: challengeFactories[source.tipo].createChallenge(source),
      durationMs: multiple ? 45000 : 30000,
      question: {
        challengeType: source.tipo,
        answerMode: multiple ? 'MULTIPLE' : 'SINGLE',
        question: source.testo,
        snippet: source.codice?.sorgente ?? null,
        options: source.opzioni.map(({ id, testo }) => ({ id, text: testo })),
      },
      solution: {
        ...(source.answerMode === 'MULTIPLE' ? { answerIds: source.risposteCorretteIds }
          : { answerId: source.rispostaCorrettaId }),
        explanation: source.spiegazione,
      },
    };
  }

  now() { return Date.now(); }
}
