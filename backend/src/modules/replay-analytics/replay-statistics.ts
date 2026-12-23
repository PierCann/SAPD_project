import type { EventData } from '../event-store/event-store.port';
import type { ReplayState } from './replay-iterator';

export function calculateReplayStatistics(events: readonly EventData[], state: Pick<ReplayState, 'leaderboard'>) {
  const rounds: { roundNumber: number; submitted: number; correct: number; partial: number }[] = [];
  for (const { type, payload } of events) {
    if (type === 'RoundStarted' && typeof payload.roundNumber === 'number') {
      rounds.push({ roundNumber: payload.roundNumber, submitted: 0, correct: 0, partial: 0 });
    } else if (type === 'AnswerSubmitted') {
      const round = rounds.at(-1);
      if (!round || round.roundNumber !== payload.roundNumber) throw new Error('Invalid answer round');
      round.submitted++;
      const { isCorrect, correct, total } = payload;
      if (isCorrect === true) {
        round.correct++;
      } else if (typeof correct === 'number' && typeof total === 'number' &&
          Number.isFinite(correct) && Number.isFinite(total) && correct > 0 && correct < total) {
        round.partial++;
      }
    }
  }
  return { teamCount: state.leaderboard.length, rounds };
}
