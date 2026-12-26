import { answerList, joinIds } from './answers';
import type { LeaderboardEntry, ReplayEvent } from '../types/session';

export type AnswerOutcome = 'right' | 'partial' | 'wrong';
export const outcomeLabels: Record<AnswerOutcome, string> = {
  right: 'giusta', partial: 'in parte giusta', wrong: 'sbagliata',
};

export interface ReplayAnswer {
  teamId: string;
  teamName: string;
  answerIds: string[];
  outcome: AnswerOutcome;
}

/** Partita ricostruita fino a un certo evento. */
export interface ReplayFrame {
  position: number;
  roundNumber: number;
  description: string;
  leaderboard: LeaderboardEntry[];
  /** Risposte del round mostrato. */
  answers: ReplayAnswer[];
}

/** Pattern Iterator: scorre gli eventi salvati avanti, indietro o con un salto. */
export class ReplayIterator {
  private readonly events: readonly ReplayEvent[];
  private position = 0;

  constructor(events: readonly ReplayEvent[]) {
    this.events = events;
  }

  get length() { return this.events.length; }
  hasNext() { return this.position < this.events.length; }
  next() { return this.seek(this.position + 1); }
  previous() { return this.seek(this.position - 1); }

  /** Riparte sempre dal primo evento: stessa posizione, stesso risultato. */
  seek(position: number): ReplayFrame {
    this.position = Math.max(0, Math.min(position, this.events.length));
    const frame: ReplayFrame = {
      position: this.position, roundNumber: 0, description: 'Inizio della partita', leaderboard: [], answers: [],
    };
    for (const event of this.events.slice(0, this.position)) apply(frame, event);
    frame.leaderboard.sort((a, b) => b.score - a.score || (a.teamId < b.teamId ? -1 : 1));
    return frame;
  }
}

function apply(frame: ReplayFrame, { type, payload }: ReplayEvent) {
  const team = frame.leaderboard.find(entry => entry.teamId === payload.teamId);
  switch (type) {
    case 'TeamJoined':
      frame.leaderboard.push({ teamId: payload.teamId!, teamName: payload.teamName!, score: 0, lastRoundDelta: 0 });
      frame.description = `È entrata la squadra ${payload.teamName}`;
      break;
    case 'RoundStarted':
      frame.roundNumber = payload.roundNumber!;
      frame.answers = [];
      for (const entry of frame.leaderboard) entry.lastRoundDelta = 0;
      frame.description = `Inizia il round ${payload.roundNumber}`;
      break;
    case 'AnswerSubmitted': {
      if (!team) throw new Error('Risposta di una squadra sconosciuta');
      const answerIds = answerList(payload);
      const outcome = payload.isCorrect ? 'right' : payload.correct ? 'partial' : 'wrong';
      frame.answers.push({ teamId: team.teamId, teamName: team.teamName, answerIds, outcome });
      frame.description = `${team.teamName} risponde ${joinIds(answerIds)}: ${outcomeLabels[outcome]}`;
      break;
    }
    case 'ScoreUpdated':
      if (!team) throw new Error('Punti di una squadra sconosciuta');
      team.score += payload.delta!;
      team.lastRoundDelta = payload.delta!;
      frame.description = `${team.teamName} prende ${payload.delta} punti`;
      break;
    case 'RoundEnded':
      frame.description = `Si chiude il round ${payload.roundNumber}`;
      break;
    case 'SessionFinished':
      frame.description = 'Fine della partita';
  }
}
