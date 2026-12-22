import { DomainError } from '../../shared/domain';
import type { ChallengeData, ChallengeType } from '../../shared/challenge-data';
import { ChallengeFactory, type Challenge, type Evaluation } from './challenge';

// Behaviour shared by catalog questions with a single correct option.
abstract class SingleAnswerChallenge implements Challenge {
  abstract readonly type: ChallengeType;
  readonly id: string;
  readonly version: number;
  private readonly options: ReadonlySet<string>;
  private readonly correctId: string;

  constructor(question: ChallengeData) {
    this.id = question.id;
    this.version = question.versione;
    this.options = new Set(question.opzioni.map(option => option.id));
    this.correctId = question.rispostaCorrettaId;
  }

  evaluate(answerId: string): Evaluation {
    if (!this.options.has(answerId)) throw new DomainError('INVALID_ANSWER', 'Unknown option');
    return { correct: Number(answerId === this.correctId), total: 1 };
  }
}

export class RecognizePatternChallenge extends SingleAnswerChallenge {
  readonly type = 'RICONOSCI_PATTERN';
}

export class FindBugChallenge extends SingleAnswerChallenge {
  readonly type = 'TROVA_ERRORE';
}

export class ClassRoleChallenge extends SingleAnswerChallenge {
  readonly type = 'RUOLO_CLASSE';
}

export class RecognizePatternFactory extends ChallengeFactory<ChallengeData> {
  createChallenge(question: ChallengeData) { return new RecognizePatternChallenge(question); }
}

export class FindBugFactory extends ChallengeFactory<ChallengeData> {
  createChallenge(question: ChallengeData) { return new FindBugChallenge(question); }
}

export class ClassRoleFactory extends ChallengeFactory<ChallengeData> {
  createChallenge(question: ChallengeData) { return new ClassRoleChallenge(question); }
}

export const challengeFactories: Readonly<Record<ChallengeType, ChallengeFactory<ChallengeData>>> = {
  RICONOSCI_PATTERN: new RecognizePatternFactory(),
  TROVA_ERRORE: new FindBugFactory(),
  RUOLO_CLASSE: new ClassRoleFactory(),
};
