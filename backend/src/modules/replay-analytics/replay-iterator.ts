import type { StoredEvent } from '../event-store/event-store.port';
import type { GameMemento, Json } from '../event-store/game-memento';
import type { GameState } from '../game-engine/game-state';

type Fact = Pick<StoredEvent, 'sessionId' | 'sequenceNumber' | 'type' | 'payload'>;
type Entry = { teamId: string; teamName: string; score: number; lastRoundDelta: number };
export interface ReplayState {
  phase: GameState['phase'];
  currentRoundNumber: number;
  lastSequenceNumber: number;
  expiresAt: number | null;
  leaderboard: Entry[];
}

function lobby(): ReplayState {
  return { phase: 'LOBBY', currentRoundNumber: 0, lastSequenceNumber: 0, expiresAt: null, leaderboard: [] };
}

function entry(value: Json): Entry {
  if (!value || typeof value !== 'object' || !('teamId' in value)) throw new Error('Invalid ranking');
  const { teamId, teamName, score, lastRoundDelta } = value;
  if (typeof teamId !== 'string' || typeof teamName !== 'string' ||
      typeof score !== 'number' || typeof lastRoundDelta !== 'number') throw new Error('Invalid team');
  return { teamId, teamName, score, lastRoundDelta };
}

function restore(snapshot: GameMemento): ReplayState {
  const { phase, currentRoundNumber, lastSequenceNumber, leaderboard } = snapshot.state;
  if ((phase !== 'ROUND_ENDED' && phase !== 'SESSION_FINISHED') ||
      currentRoundNumber !== snapshot.roundNumber || lastSequenceNumber !== snapshot.sequenceNumber ||
      !Array.isArray(leaderboard)) throw new Error('Invalid round snapshot');
  return { phase, currentRoundNumber, lastSequenceNumber, expiresAt: null, leaderboard: leaderboard.map(entry) };
}

function apply(state: ReplayState, { type, payload, sequenceNumber }: Fact) {
  switch (type) {
    case 'TeamJoined':
      state.leaderboard.push(entry({ ...payload, score: 0, lastRoundDelta: 0 }));
      break;
    case 'RoundStarted':
      if (typeof payload.roundNumber !== 'number' || typeof payload.expiresAt !== 'number')
        throw new Error('Invalid round');
      state.phase = 'ACTIVE';
      state.currentRoundNumber = payload.roundNumber;
      state.expiresAt = payload.expiresAt;
      break;
    case 'AnswerSubmitted':
      break; // Points belong exclusively to the following ScoreUpdated.
    case 'ScoreUpdated': {
      const team = state.leaderboard.find(row => row.teamId === payload.teamId);
      if (!team || typeof payload.delta !== 'number') throw new Error('Invalid score');
      team.score += payload.delta;
      team.lastRoundDelta = payload.delta;
      break;
    }
    case 'RoundEnded':
    case 'SessionFinished':
      state.phase = type === 'RoundEnded' ? 'ROUND_ENDED' : 'SESSION_FINISHED';
      state.expiresAt = null;
      break;
    default: throw new Error('Unknown replay event');
  }
  if (type === 'TeamJoined' || type === 'ScoreUpdated') {
    state.leaderboard.sort((a, b) => b.score - a.score || (a.teamId < b.teamId ? -1 : a.teamId > b.teamId ? 1 : 0));
  }
  state.lastSequenceNumber = sequenceNumber;
}

export class ReplayIterator {
  private cursor = lobby();
  private readonly snapshots: GameMemento[];

  constructor(sessionId: string, private readonly events: readonly Fact[], snapshots: readonly GameMemento[] = []) {
    if (events.some((event, i) => event.sessionId !== sessionId || event.sequenceNumber !== i + 1) ||
        snapshots.some(snapshot => snapshot.sessionId !== sessionId)) throw new Error('Invalid replay stream');
    this.snapshots = [...snapshots].sort((a, b) => b.sequenceNumber - a.sequenceNumber);
  }

  hasNext() { return this.cursor.lastSequenceNumber < this.events.length; }

  next() {
    if (this.hasNext()) apply(this.cursor, this.events[this.cursor.lastSequenceNumber]);
    return structuredClone(this.cursor);
  }

  previous() { return this.seek(this.cursor.lastSequenceNumber - 1); }

  seek(seq: number) {
    if (!Number.isSafeInteger(seq)) throw new RangeError('Expected integer sequence');
    const target = Math.max(0, Math.min(seq, this.events.length));
    const snapshot = this.snapshots.find(s => s.sequenceNumber > 0 && s.sequenceNumber <= target);
    const state = snapshot ? restore(snapshot) : lobby();
    while (state.lastSequenceNumber < target) apply(state, this.events[state.lastSequenceNumber]);
    this.cursor = state;
    return structuredClone(state);
  }
}
