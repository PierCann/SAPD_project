import { settings, type Settings } from '../game-engine/scoring';
import type { RoundStarted } from '../game-engine/events';
import { Inject, Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { DomainError } from '../../shared/domain';
import type { Sfida } from '../../shared/sfida';
import { CATALOGO_SFIDE, type CatalogoSfidePort } from '../game-engine/catalogo/catalogo.port';
import type { Challenge } from '../game-engine/challenge';
import { challengeFactories } from '../game-engine/challenge-factories';

// Challenge stays on the server. Question is public, solution only after the round.
export interface PlayableRound {
  readonly catalogEntry: Sfida;
  readonly settings: Settings;
  readonly challenge: Challenge;
  readonly question: {
    challengeType: Sfida['tipo']; question: string; snippet: string | null; options: { id: string; text: string }[];
  };
  readonly solution: { answerId: string; explanation: string };
}

@Injectable()
export class RoundSource {
  readonly durationMs = 30000;

  constructor(@Inject(CATALOGO_SFIDE) private readonly catalog: CatalogoSfidePort) {}

  // Pick a question not used in this session. Once all are used, avoid only the last one.
  pick(played: readonly string[], tipo?: Sfida['tipo']): PlayableRound {
    const all = this.catalog.elenca({ tipo });
    const unused = all.filter(({ id }) => !played.includes(id));
    const candidates = unused.length ? unused : all.length === 1 ? all : all.filter(({ id }) => id !== played.at(-1));
    if (!candidates.length) throw new DomainError('EMPTY_CATALOG', 'No challenge available');
    return this.build(candidates[randomInt(candidates.length)]);
  }

  get(id: string): PlayableRound {
    const question = this.catalog.trovaPerId(id);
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
  private build(source: Sfida): PlayableRound {
    return {
      catalogEntry: source, settings: settings({}),
      challenge: challengeFactories[source.tipo].createChallenge(source),
      question: {
        challengeType: source.tipo,
        question: source.testo,
        snippet: source.codice?.sorgente ?? null,
        options: source.opzioni.map(({ id, testo }) => ({ id, text: testo })),
      },
      solution: { answerId: source.rispostaCorrettaId, explanation: source.spiegazione },
    };
  }

  now() { return Date.now(); }
}
