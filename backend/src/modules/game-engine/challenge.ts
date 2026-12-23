import { DomainError } from '../../shared/domain';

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
  // Pure evaluation of a server-resolved option, including multi-part answers.
  evaluate(answerId: string): Evaluation;
}

export abstract class ChallengeFactory<Question> {
  abstract createChallenge(question: Question): Challenge;
}
