export type Evaluation = Readonly<{ correct: number; total: number }>;

export interface Challenge {
  readonly id: string;
  // Pure evaluation of a server-resolved option, including multi-part answers.
  evaluate(answerId: string): Evaluation;
}

export abstract class ChallengeFactory<Question> {
  abstract createChallenge(question: Question): Challenge;
}
