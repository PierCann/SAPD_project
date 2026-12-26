import { DomainError } from '../../shared/domain';
import type { ChallengeData, ChallengeType } from '../../shared/challenge-data';
import {
  ChallengeFactory, evaluateMultipleSelection, type Challenge, type Evaluation, type Selection,
} from './challenge';

// Behaviour shared by catalog questions, with one or more correct options.
abstract class CatalogChallenge implements Challenge {
  abstract readonly type: ChallengeType;
  readonly id: string;
  readonly version: number;
  private readonly options: readonly string[];
  private readonly solution: Selection;

  constructor(question: ChallengeData) {
    this.id = question.id;
    this.version = question.versione;
    this.options = question.opzioni.map(option => option.id);
    this.solution = question.answerMode === 'MULTIPLE' ? question.risposteCorretteIds : question.rispostaCorrettaId;
  }

  evaluate(selection: Selection): Evaluation {
    if (typeof this.solution !== 'string') {
      if (typeof selection === 'string') throw new DomainError('INVALID_ANSWER', 'Expected a list of options');
      return evaluateMultipleSelection(selection, this.solution, this.options);
    }
    if (typeof selection !== 'string') throw new DomainError('INVALID_ANSWER', 'Expected a single option');
    if (!this.options.includes(selection)) throw new DomainError('INVALID_ANSWER', 'Unknown option');
    return { correct: Number(selection === this.solution), total: 1 };
  }
}

export class RecognizePatternChallenge extends CatalogChallenge {
  readonly type = 'RICONOSCI_PATTERN';
}

export class FindBugChallenge extends CatalogChallenge {
  readonly type = 'TROVA_ERRORE';
}

export class ClassRoleChallenge extends CatalogChallenge {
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
