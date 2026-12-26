import { createHash } from 'node:crypto';
import { Round, settings, strategyFor } from '../game-engine/scoring';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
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
import { SessionsService, type PreviousCommand, type TeamRow } from '../sessions/sessions.service';
import { RoundSource, type PlayableRound } from './round-source';
import { selectionOf, type Ack, type Message } from './game-messages';
import { progress, ranking, SessionRoomObserver, TeacherRoomObserver } from './room-observers';

type Write = Exclude<Message, { name: 'session:sync' }>;

@Injectable()
export class GamePipeline {
  private readonly queue = new SessionQueue();
  private io!: Server;
  private readonly activeTeams = new Map<string, { sequence: number; rows: TeamRow[]; round: PlayableRound }>();

  private remember(sessionId: string, sequence: number, rows: TeamRow[], round: PlayableRound) {
    // Limit memory even if the teacher leaves without ending the round.
    this.activeTeams.delete(sessionId);
    if (this.activeTeams.size >= 64) {
      const oldest = this.activeTeams.keys().next();
      if (!oldest.done) this.activeTeams.delete(oldest.value);
    }
    this.activeTeams.set(sessionId, { sequence, rows, round });
  }

  constructor(private readonly pool: Pool, private readonly sessions: SessionsService,
    private readonly auth: AuthService, private readonly source: RoundSource,
    @Inject(EVENT_STORE) private readonly store: EventStorePort) {}

  bind(io: Server) { this.io = io; }

  // Resolve the question from committed events, so a restart keeps the current round.
  private async currentRound(sessionId: string) {
    const payload = await this.sessions.latestStart(sessionId);
    return payload && this.source.restore(payload);
  }

  private async publish(game: Game, events: readonly GameEvent[], user: Principal, round?: PlayableRound) {
    const state = await this.sessions.state(game.sessionId, user);
    const teams = await this.sessions.teams(state);
    if (round && events[0]?.type === 'RoundStarted' && state.phase === 'ACTIVE') {
      this.remember(game.sessionId, state.lastSequenceNumber, teams, round);
    }
    game.addObserver(new SessionRoomObserver(this.io, state, teams, round));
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

  private previous(message: Write, user: Principal, row: PreviousCommand | null) {
    const { sessionId } = message.body;
    if (!row) return;
    const matches = message.name === 'command:start_round' ? row.type === 'RoundStarted' &&
        row.payload.requestedType === message.body.challengeType &&
        JSON.stringify(settings(row.payload)) === JSON.stringify(settings(message.body))
      : message.name === 'command:end_round' ? row.type === 'RoundEnded' &&
        row.payload.roundNumber === message.body.roundNumber && row.finished === !!message.body.final
      : row.type === 'AnswerSubmitted' && row.payload.roundNumber === message.body.roundNumber &&
        JSON.stringify(selectionOf(row.payload)) === JSON.stringify(selectionOf(message.body));
    if (!matches || row.session !== sessionId || row.actor !== user.sub || row.role !== user.role) {
      throw new DomainError('COMMAND_CONFLICT', 'Conflicting retry');
    }
    return row.last;
  }

  private readonly timers = new Map<string, NodeJS.Timeout>();
  private stopped = false;

  onModuleDestroy() {
    this.stopped = true;
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  private cancel(sessionId: string) {
    clearTimeout(this.timers.get(sessionId));
    this.timers.delete(sessionId);
  }

  async recoverTimers() {
    const { rows } = await this.pool.query<{
      id: string; teacher_id: string; current_round_number: number; expires_at: Date;
    }>(`SELECT s.id,s.teacher_id,p.current_round_number,p.expires_at
       FROM sessions s JOIN session_projections p ON p.session_id=s.id WHERE p.phase='ACTIVE'`);
    for (const row of rows) {
      this.schedule(row.id, row.teacher_id, row.current_round_number, row.expires_at.getTime());
    }
  }

  private schedule(sessionId: string, teacherId: string, roundNumber: number, deadline: number) {
    this.cancel(sessionId);
    if (this.stopped) return;
    const timer = setTimeout(() => {
      if (this.timers.get(sessionId) !== timer) return;
      this.timers.delete(sessionId);
      // A stable UUID with the same format as client command keys.
      const hex = createHash('sha256').update('timeout/' + teacherId + '/' + sessionId + '/' + roundNumber).digest('hex');
      const commandId = [hex.slice(0, 8), hex.slice(8, 12), '4' + hex.slice(13, 16),
        '8' + hex.slice(17, 20), hex.slice(20, 32)].join('-');
      void this.queue.run(sessionId, async () => {
        if (this.stopped) return;
        try {
          await this.execute({ name: 'command:end_round', body: { sessionId, commandId, roundNumber } },
            { role: 'TEACHER', sub: teacherId }, () => {}, true);
        } catch (error) {
          if (error instanceof NotFoundException) return;
          Logger.error('Automatic round closure failed', 'GamePipeline');
          if (!(error instanceof DomainError)) {
            this.schedule(sessionId, teacherId, roundNumber, this.source.now() + 2000);
          }
        }
      });
    }, Math.max(0, deadline - this.source.now()));
    this.timers.set(sessionId, timer.unref());
  }

  run(message: Message, token: string, ack: Ack) {
    const { sessionId } = message.body;
    return this.queue.run(sessionId, async () => {
      const user = this.auth.authenticate(token);
      if (message.name === 'session:sync') {
        const state = await this.sessions.state(sessionId, user);
        const teams = await this.sessions.teams(state);
        const active = state.phase === 'ACTIVE';
        const closed = state.phase === 'ROUND_ENDED' || state.phase === 'SESSION_FINISHED';
        const round = active || closed ? await this.currentRound(sessionId) : undefined;
        return ack({ ok: true, state: {
          ...state, expiresAt: state.expiresAt?.getTime() ?? null,
          teams: teams.map(({ teamId, teamName }) => ({ teamId, teamName })),
          ...(active && round?.settings), ...(active && round?.question),
          ...(closed && { ...round?.solution, leaderboard: ranking(teams) }),
          ...(state.phase === 'SESSION_FINISHED' && { podium: ranking(teams).slice(0, 3) }),
          ...(user.role === 'TEACHER' ? { progress: progress(teams) }
            : { answered: teams.some(t => t.teamId === user.teamId && t.answered) }),
        } });
      }
      return this.execute(message, user, ack);
    });
  }

  private async execute(message: Write, user: Principal, ack: Ack, automatic = false) {
    const { sessionId } = message.body;
    this.auth.requireRole(user, message.name === 'command:submit_answer' ? 'STUDENT' : 'TEACHER');
    const { commandId } = message.body;
    const success = (lastSequenceNumber: number) => ack({ ok: true, ...(user.role === 'TEACHER' && { commandId }), lastSequenceNumber });
    const { state, previous: retry } = await this.sessions.commandState(sessionId, user, commandId);
    if (automatic && message.name === 'command:end_round') {
      if (state.phase !== 'ACTIVE' || state.currentRoundNumber !== message.body.roundNumber) return;
      if (state.expiresAt && state.expiresAt.getTime() > this.source.now()) {
        return this.schedule(sessionId, user.sub, state.currentRoundNumber, state.expiresAt.getTime());
      }
    }
    const previous = this.previous(message, user, retry);
    if (previous !== undefined) return success(previous);

    // Only answers use this view. Closing the round always loads the sorted SQL ranking.
    const cached = this.activeTeams.get(sessionId);
    if (cached && cached.sequence !== state.lastSequenceNumber) this.activeTeams.delete(sessionId);
    const fresh = state.phase === 'ACTIVE' && cached?.sequence === state.lastSequenceNumber ? cached : undefined;
    const teams = message.name === 'command:submit_answer' && fresh ? fresh.rows : await this.sessions.teams(state);
    const current = fresh?.round ?? (state.phase === 'ACTIVE' ? await this.currentRound(sessionId) : undefined);
    const game = Game.restore(sessionId, state, teams, current?.challenge, () => this.source.now(),
      current && new Round(strategyFor(current.settings)));
    const next = message.name === 'command:start_round' && !current
      ? { ...this.source.pick(await this.sessions.playedChallenges(sessionId), message.body.challengeType),
          settings: settings(message.body) } : current;
    const command = message.name === 'command:start_round'
      ? new StartRoundCommand(message.body, next!.challenge, next!.durationMs,
        strategyFor(next!.settings), { ...next!.settings, challengeType: next!.question.challengeType,
          requestedType: message.body.challengeType, catalogEntry: next!.catalogEntry })
      : message.name === 'command:end_round'
        ? new EndRoundCommand(message.body, message.body.roundNumber, message.body.final)
        : new SubmitAnswerCommand(message.body, message.body.roundNumber, user.sub, selectionOf(message.body));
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
      const stored = await this.sessions.commandState(sessionId, user, commandId);
      const original = this.previous(message, user, stored.previous);
      if (original === undefined) throw new DomainError('COMMAND_CONFLICT', 'Missing original');
      return success(original);
    }
    decision.apply();
    if (first.type === 'AnswerSubmitted' && second?.type === 'ScoreUpdated') {
      const { delta, correctStreak } = second.payload;
      const updated = teams.map(team => team.teamId === user.sub ? {
        ...team, answered: true, correct: first.payload.isCorrect, correctStreak,
        score: team.score + delta, lastRoundDelta: delta,
      } : team);
      if (current) this.remember(sessionId, last, updated, current);
      success(last);
      game.addObserver(new TeacherRoomObserver(this.io, updated));
      for (const event of decision.events) game.notifyAll(event);
    } else {
      this.activeTeams.delete(sessionId);
      if (first.type === 'RoundStarted') this.schedule(sessionId, user.sub, round, first.payload.expiresAt);
      else this.cancel(sessionId);
      success(last);
      await this.publish(game, decision.events, user, next);
    }
  }
}
