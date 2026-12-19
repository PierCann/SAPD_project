import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import type { Server } from 'socket.io';
import { DomainError } from '../../shared/domain';
import { EVENT_STORE, type EventStorePort, type ProjectionUpdate } from '../event-store/event-store.port';
import { GameMemento } from '../event-store/game-memento';
import { StartRoundCommand, EndRoundCommand, SubmitAnswerCommand } from '../game-engine/commands';
import { Game } from '../game-engine/game';
import type { GameEvent } from '../game-engine/events';
import { SessionQueue } from '../game-engine/session-queue';
import { AuthService, type Principal } from '../sessions/auth.service';
import { SessionsService, type SessionState } from '../sessions/sessions.service';
import { RoundSource } from './round-source';
import type { Ack, Message } from './game-messages';
import { progress, ranking, SessionRoomObserver, TeacherRoomObserver, type TeamRow } from './room-observers';

type Write = Exclude<Message, { name: 'session:sync' }>;

@Injectable()
export class GamePipeline {
  private readonly queue = new SessionQueue();
  private io!: Server;

  constructor(private readonly pool: Pool, private readonly sessions: SessionsService,
    private readonly auth: AuthService, private readonly source: RoundSource,
    @Inject(EVENT_STORE) private readonly store: EventStorePort) {}

  bind(io: Server) { this.io = io; }

  private async teams(state: SessionState) {
    const { rows } = await this.pool.query<TeamRow>(
      `SELECT l.team_id AS "teamId", l.team_name AS "teamName", l.score,
         l.correct_streak AS "correctStreak", l.last_round_delta AS "lastRoundDelta",
         a.team_id IS NOT NULL AS answered, coalesce(a.is_correct,false) AS correct
       FROM leaderboard_projections l LEFT JOIN round_answer_projections a
       ON a.session_id=l.session_id AND a.team_id=l.team_id AND a.round_number=$2
       WHERE l.session_id=$1 ORDER BY l.score DESC,l.team_id`, [state.sessionId, state.currentRoundNumber]);
    return rows;
  }

  private async publish(game: Game, events: readonly GameEvent[], user: Principal) {
    const state = await this.sessions.state(game.sessionId, user);
    const teams = await this.teams(state);
    game.addObserver(new SessionRoomObserver(this.io, state, teams, this.source));
    game.addObserver(new TeacherRoomObserver(this.io, teams));
    for (const event of events) game.notifyAll(event);
  }

  async join(code: string, teamName: string, commandId: string,
    respond: (body: { sessionId: string; teamId: string; token: string }) => void) {
    const { rows: [room] } = await this.pool.query<{ id: string }>('SELECT id FROM sessions WHERE code=$1', [code]);
    if (!room) throw new NotFoundException();
    return this.queue.run(room.id, async () => {
      const { created, ...body } = await this.sessions.join(code, teamName, commandId);
      const { sessionId, teamId } = body;
      const game = new Game(sessionId);
      const event = { type: 'TeamJoined', sessionId, payload: { teamId, teamName } } as const;
      game.applyTeamJoined(event);
      respond(body);
      if (created) await this.publish(game, [event], { role: 'STUDENT', sub: teamId, teamId, sessionId });
    });
  }

  private async previous(message: Write, user: Principal) {
    const { sessionId, commandId } = message.body;
    const { rows: [row] } = await this.pool.query<{
      type: string; actor: string; role: string; session: string;
      payload: { roundNumber: number; answerId?: string }; last: number; finished: boolean;
    }>(
      `SELECT e.event_type AS type,e.actor_id AS actor,e.actor_role AS role,e.session_id AS session,
         e.payload,coalesce(max(c.sequence_number),e.sequence_number) AS last,
         coalesce(bool_or(c.event_type='SessionFinished'),false) AS finished
       FROM domain_events e LEFT JOIN domain_events c ON c.parent_command_id=e.command_id
       WHERE e.command_id=$1 GROUP BY e.id`, [commandId]);
    if (!row) return;
    const matches = message.name === 'command:start_round' ? row.type === 'RoundStarted'
      : message.name === 'command:end_round' ? row.type === 'RoundEnded' &&
        row.payload.roundNumber === message.body.roundNumber && row.finished === !!message.body.final
      : row.type === 'AnswerSubmitted' && row.payload.roundNumber === message.body.roundNumber &&
        row.payload.answerId === message.body.answerId;
    if (!matches || row.session !== sessionId || row.actor !== user.sub || row.role !== user.role) {
      throw new DomainError('COMMAND_CONFLICT', 'Conflicting retry');
    }
    return row.last;
  }

  run(message: Message, token: string, ack: Ack) {
    const { sessionId } = message.body;
    return this.queue.run(sessionId, async () => {
      const user = this.auth.authenticate(token);
      const state = await this.sessions.state(sessionId, user);
      if (message.name === 'session:sync') {
        const teams = await this.teams(state);
        const active = state.phase === 'ACTIVE';
        const closed = state.phase === 'ROUND_ENDED' || state.phase === 'SESSION_FINISHED';
        return ack({ ok: true, state: {
          ...state, expiresAt: state.expiresAt?.getTime() ?? null,
          teams: teams.map(({ teamId, teamName }) => ({ teamId, teamName })),
          ...(active && { ...this.source.question, challengeId: this.source.challenge.id }),
          ...(closed && { ...this.source.solution, leaderboard: ranking(teams) }),
          ...(state.phase === 'SESSION_FINISHED' && { podium: ranking(teams).slice(0, 3) }),
          ...(user.role === 'TEACHER' ? { progress: progress(teams) }
            : { answered: teams.some(t => t.teamId === user.teamId && t.answered) }),
        } });
      }
      this.auth.requireRole(user, message.name === 'command:submit_answer' ? 'STUDENT' : 'TEACHER');
      const { commandId } = message.body;
      const success = (lastSequenceNumber: number) => ack({ ok: true, commandId, lastSequenceNumber });
      const previous = await this.previous(message, user);
      if (previous !== undefined) return success(previous);

      const teams = await this.teams(state);
      const game = Game.restore(sessionId, state, teams, this.source.challenge, () => this.source.now());
      const command = message.name === 'command:start_round'
        ? new StartRoundCommand(message.body, this.source.challenge, this.source.durationMs)
        : message.name === 'command:end_round'
          ? new EndRoundCommand(message.body, message.body.roundNumber, message.body.final)
          : new SubmitAnswerCommand(message.body, message.body.roundNumber, user.sub, message.body.answerId);
      const decision = command.execute(game);
      const [first, second] = decision.events;
      const last = state.lastSequenceNumber + decision.events.length;
      const projections: ProjectionUpdate[] = [];
      let snapshot: GameMemento | undefined;
      let phase = state.phase;
      let round = state.currentRoundNumber;
      let expiresAt = state.expiresAt;
      if (first.type === 'RoundStarted') {
        phase = 'ACTIVE';
        round = first.payload.roundNumber;
        expiresAt = new Date(first.payload.expiresAt);
      } else if (first.type === 'RoundEnded') {
        phase = second ? 'SESSION_FINISHED' : 'ROUND_ENDED';
        expiresAt = null;
        snapshot = new GameMemento(sessionId, round, last, {
          phase, currentRoundNumber: round, lastSequenceNumber: last, leaderboard: ranking(teams),
        });
      } else if (first.type === 'AnswerSubmitted' && second?.type === 'ScoreUpdated') {
        const team = teams.find(t => t.teamId === user.sub);
        if (!team) throw new DomainError('UNKNOWN_TEAM', 'Missing team');
        const { delta, correctStreak } = second.payload;
        projections.push({ kind: 'answer', teamId: user.sub, roundNumber: round,
          isCorrect: first.payload.isCorrect, pointsEarned: delta },
        { kind: 'score', teamId: user.sub, teamName: team.teamName, delta, correctStreak });
      } else throw new DomainError('INVALID_EVENTS', 'Unexpected decision');
      if (phase !== state.phase) projections.push({ kind: 'phase', phase, roundNumber: round });
      projections.push({ kind: 'session', phase, currentRoundNumber: round, teamCount: state.teamCount, expiresAt });
      const result = await this.store.append({
        commandId, sessionId, actorId: user.sub, actorRole: user.role,
        firstSequenceNumber: state.lastSequenceNumber + 1, events: decision.events, projections, snapshot,
      });
      if (result.status === 'duplicate') {
        const original = await this.previous(message, user);
        if (original === undefined) throw new DomainError('COMMAND_CONFLICT', 'Missing original');
        return success(original);
      }
      decision.apply();
      success(last);
      await this.publish(game, decision.events, user);
    });
  }
}
