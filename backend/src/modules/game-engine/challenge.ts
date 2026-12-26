import { DomainError } from '../../shared/domain';

// One option ID for SINGLE questions, a list for MULTIPLE ones.
export type Selection = string | readonly string[];

export type Evaluation = Readonly<{ correct: number; total: number }>;

export function evaluateMultipleSelection(
  selectedIds: readonly string[], correctIds: readonly string[], validOptionIds: readonly string[],
): Evaluation {
  const options = new Set(validOptionIds);
  for (const ids of [validOptionIds, correctIds, selectedIds]) {
    if (!ids.length || new Set(ids).size !== ids.length ||
        ids.some(id => typeof id !== 'string' || !id.trim() || !options.has(id))) {
      throw new DomainError('INVALID_ANSWER', 'Expected distinct, valid option IDs');
    }
  }
  const solutions = new Set(correctIds);
  const truePositives = selectedIds.filter(id => solutions.has(id)).length;
  const falsePositives = selectedIds.length - truePositives;
  return { correct: Math.max(0, truePositives - falsePositives), total: correctIds.length };
}

export interface Challenge {
  readonly id: string;
  readonly version?: number; // Catalog revision, kept in the event for replay.
  // Pure evaluation of server-resolved options, including multi-part answers.
  evaluate(selection: Selection): Evaluation;
}

export abstract class ChallengeFactory<Question> {
  abstract createChallenge(question: Question): Challenge;
}
