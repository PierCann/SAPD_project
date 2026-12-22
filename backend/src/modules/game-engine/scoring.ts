import { DomainError } from '../../shared/domain';
import type { Evaluation } from './challenge';

export type Answer = Evaluation & {
  readonly correctStreak: number; // Includes this answer.
  readonly firstCorrect: boolean;
};

export function isCorrect(answer: Evaluation): boolean {
  const { correct, total } = answer;
  if (!Number.isSafeInteger(total) || total < 1 || !Number.isSafeInteger(correct) ||
      correct < 0 || correct > total) {
    throw new DomainError('INVALID_EVALUATION', 'Invalid correct or total count');
  }
  return correct === total;
}

export interface ScoringStrategy {
  calculate(answer: Answer, seconds: number): number;
}

export class ExactScoring implements ScoringStrategy {
  calculate(answer: Answer, _seconds: number) {
    return isCorrect(answer) ? 100 : 0;
  }
}

export class PartialScoring implements ScoringStrategy {
  calculate(answer: Answer, _seconds: number) {
    isCorrect(answer);
    return Math.round(100 * answer.correct / answer.total);
  }
}

export class SpeedBonusScoring implements ScoringStrategy {
  calculate(answer: Answer, seconds: number) {
    return isCorrect(answer) ? 100 + Math.floor(seconds) : 0;
  }
}

export abstract class ScoringDecorator implements ScoringStrategy {
  constructor(private readonly wrapped: ScoringStrategy) {}
  protected abstract bonus(answer: Answer): number;

  calculate(answer: Answer, seconds: number) {
    const base = this.wrapped.calculate(answer, seconds);
    return base + (isCorrect(answer) ? this.bonus(answer) : 0);
  }
}

export class StreakBonusDecorator extends ScoringDecorator {
  protected bonus(answer: Answer) {
    return answer.correctStreak >= 3 ? 50 : 0;
  }
}

export class FirstCorrectBonusDecorator extends ScoringDecorator {
  protected bonus(answer: Answer) {
    return answer.firstCorrect ? 30 : 0;
  }
}

export class Round {
  constructor(private strategy: ScoringStrategy = new ExactScoring()) {}

  setStrategy(strategy: ScoringStrategy) {
    this.strategy = strategy;
  }

  score(answer: Answer, seconds: number) {
    if (!Number.isFinite(seconds) || seconds < 0) {
      throw new DomainError('INVALID_TIME', 'Expected non-negative seconds');
    }
    const points = this.strategy.calculate(answer, seconds);
    if (!Number.isSafeInteger(points) || points < 0 || points > 2147483647) {
      throw new DomainError('INVALID_SCORE', 'Expected non-negative integer points');
    }
    return points;
  }
}

export const rules = ['EXACT', 'PARTIAL', 'SPEED_BONUS'] as const;
export interface Settings {
  scoringRule: typeof rules[number];
  streakBonus: boolean;
  firstCorrectBonus: boolean;
}

export function settings(input: Partial<Settings>): Settings {
  return { scoringRule: input.scoringRule ?? 'EXACT', streakBonus: input.streakBonus ?? false,
    firstCorrectBonus: input.firstCorrectBonus ?? false };
}

export function strategyFor(config: Settings): ScoringStrategy {
  let strategy: ScoringStrategy = config.scoringRule === 'PARTIAL' ? new PartialScoring()
    : config.scoringRule === 'SPEED_BONUS' ? new SpeedBonusScoring() : new ExactScoring();
  if (config.streakBonus) strategy = new StreakBonusDecorator(strategy);
  return config.firstCorrectBonus ? new FirstCorrectBonusDecorator(strategy) : strategy;
}
