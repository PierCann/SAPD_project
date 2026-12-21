import { ChallengeFactory, type Challenge } from '../src/modules/game-engine/challenge';
import {
  ExactScoring, FirstCorrectBonusDecorator, PartialScoring, Round,
  SpeedBonusScoring, StreakBonusDecorator,
} from '../src/modules/game-engine/scoring';

class QuizFactory extends ChallengeFactory<readonly string[]> {
  createChallenge(question: readonly string[]): Challenge {
    return {
      id: 'quiz',
      evaluate: answer => ({
        correct: question.filter((key, i) => key === answer[i]).length, total: question.length,
      }),
    };
  }
}

const challenge = new QuizFactory().createChallenge(['a', 'b', 'c']);
const answer = (value: string) => ({
  ...challenge.evaluate(value), correctStreak: 3, firstCorrect: true,
});

it('switches strategy without changing the product or rounding fractional seconds up', () => {
  const round = new Round();
  expect(round.score(answer('abc'), 8)).toBe(100);
  expect(round.score(answer('abb'), 8)).toBe(0);
  round.setStrategy(new PartialScoring());
  expect(round.score(answer('abb'), 8)).toBe(67);
  expect(round.score(answer('aaa'), 8)).toBe(33);
  expect(round.score({ ...answer('aaa'), correct: 1, total: 8 }, 0)).toBe(13);
  round.setStrategy(new SpeedBonusScoring());
  expect(round.score(answer('abc'), 8.99)).toBe(108);
  expect(round.score(answer('abb'), 8)).toBe(0);
});

it.each([
  { base: new ExactScoring(), points: 100, partial: 0 },
  { base: new PartialScoring(), points: 100, partial: 67 },
  { base: new SpeedBonusScoring(), points: 108, partial: 0 },
])('applies independent bonuses to fully correct answers only ($points)', ({ base, points, partial }) => {
  const streak = new StreakBonusDecorator(base);
  const first = new FirstCorrectBonusDecorator(base);
  const both = new FirstCorrectBonusDecorator(streak);
  expect(streak.calculate(answer('abc'), 8)).toBe(points + 50);
  expect(first.calculate(answer('abc'), 8)).toBe(points + 30);
  expect(both.calculate(answer('abc'), 8)).toBe(points + 80);
  expect(both.calculate({ ...answer('abc'), correctStreak: 2, firstCorrect: false }, 8)).toBe(points);
  expect(both.calculate({ ...answer('abc'), correctStreak: 4, firstCorrect: false }, 8)).toBe(points + 50);
  for (const strategy of [streak, first, both]) {
    expect(strategy.calculate(answer('xxx'), 8)).toBe(0);
    expect(strategy.calculate(answer('abb'), 8)).toBe(partial);
  }
});

it('rejects invalid counts, time and non-integral custom scores', () => {
  expect(() => new Round().score({ ...answer('abc'), total: 0 }, 1)).toThrow();
  expect(() => new Round().score(answer('abc'), -1)).toThrow();
  expect(() => new Round({ calculate: () => 1.5 }).score(answer('abc'), 1)).toThrow();
});
