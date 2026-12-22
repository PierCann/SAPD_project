import type { Server } from 'socket.io';
import type { GameEvent, GameObserver } from '../game-engine/events';
import type { SessionState, TeamRow } from '../sessions/sessions.service';
import type { PlayableRound } from './round-source';

export function ranking(teams: readonly TeamRow[]) {
  return teams.map(({ teamId, teamName, score, lastRoundDelta }) =>
    ({ teamId, teamName, score, lastRoundDelta }));
}

export function progress(teams: readonly TeamRow[]) {
  return { received: teams.filter(t => t.answered).length, total: teams.length };
}

// All observers receive the same committed CQRS view, read once inside the FIFO.
export class SessionRoomObserver implements GameObserver {
  constructor(private readonly io: Server, private readonly state: SessionState,
    private readonly teams: readonly TeamRow[], private readonly round?: PlayableRound) {}

  notify(event: GameEvent) {
    const room = this.io.to('session:' + event.sessionId);
    const meta = { sessionId: event.sessionId, lastSequenceNumber: this.state.lastSequenceNumber };
    switch (event.type) {
      case 'TeamJoined':
        room.emit('event:team_joined', { ...meta, ...event.payload, teamCount: this.state.teamCount });
        break;
      case 'RoundStarted':
        // The challenge id would reveal the answer.
        room.emit('event:round_started', { ...meta, roundNumber: event.payload.roundNumber,
          expiresAt: event.payload.expiresAt, ...this.round?.settings, ...this.round?.question });
        break;
      case 'RoundEnded':
        room.emit('event:round_ended', { ...meta, ...event.payload, ...this.round?.solution,
          leaderboard: ranking(this.teams) });
        break;
      case 'SessionFinished':
        room.emit('event:session_finished', { ...meta, ...event.payload, podium: ranking(this.teams).slice(0, 3) });
    }
  }
}

export class TeacherRoomObserver implements GameObserver {
  constructor(private readonly io: Server, private readonly teams: readonly TeamRow[]) {}

  notify(event: GameEvent) {
    if (event.type !== 'AnswerSubmitted') return;
    this.io.to('teacher:' + event.sessionId).emit('event:answer_progress', {
      sessionId: event.sessionId, roundNumber: event.payload.roundNumber, ...progress(this.teams),
    });
  }
}
