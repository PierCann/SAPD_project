import type { RoundStarted } from '../game-engine/events';
import {
  ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { DatabaseError, Pool, type PoolClient } from 'pg';
import { AuthService, type Principal } from './auth.service';

export interface SessionState {
  sessionId: string;
  phase: string;
  currentRoundNumber: number;
  lastSequenceNumber: number;
  teamCount: number;
  expiresAt: Date | null;
}

export interface TeamRow {
  teamId: string;
  teamName: string;
  score: number;
  lastRoundDelta: number;
  correctStreak: number;
  answered: boolean;
  correct: boolean;
}

export interface PreviousCommand {
  type: string; actor: string; role: string; session: string;
  payload: Partial<RoundStarted['payload']> & { roundNumber: number; answerId?: string; answerIds?: string[] }; last: number; finished: boolean;
}

const stateSql = `SELECT s.id AS "sessionId", p.phase, p.current_round_number AS "currentRoundNumber",
     p.last_sequence_number AS "lastSequenceNumber", p.team_count AS "teamCount",
     p.expires_at AS "expiresAt",
     (s.teacher_id=$2 OR (s.id=$3 AND EXISTS (
        SELECT 1 FROM teams WHERE session_id=s.id AND id=$4
     ))) IS TRUE AS allowed
  FROM sessions s JOIN session_projections p ON s.id=p.session_id WHERE s.id=$1`;

const teamsSql = `SELECT l.team_id AS "teamId", l.team_name AS "teamName", l.score,
    l.correct_streak AS "correctStreak", l.last_round_delta AS "lastRoundDelta",
    a.team_id IS NOT NULL AS answered, coalesce(a.is_correct,false) AS correct
  FROM leaderboard_projections l LEFT JOIN round_answer_projections a
  ON a.session_id=l.session_id AND a.team_id=l.team_id AND a.round_number=$2
  WHERE l.session_id=$1 ORDER BY l.score DESC,l.team_id`;

@Injectable()
export class SessionsService {
  constructor(private readonly pool: Pool, private readonly auth: AuthService) {}

  async create(user: Principal) {
    this.auth.requireRole(user, 'TEACHER');
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = randomBytes(4).toString('hex').toUpperCase();
      const { rows: [session] } = await this.pool.query<{ sessionId: string }>(
        `WITH created AS (
           INSERT INTO sessions(code, teacher_id) VALUES ($1,$2)
           ON CONFLICT(code) DO NOTHING RETURNING id, status
         )
         INSERT INTO session_projections(session_id, phase)
         SELECT id, status FROM created RETURNING session_id AS "sessionId"`, [code, user.sub],
      );
      if (session) return { ...session, code };
    }
    throw new ServiceUnavailableException();
  }

  async join(code: string, teamName: string, commandId: string) {
    const client = await this.pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN');
      const { sessionId, teamId, created } = await this.register(client, code, teamName, commandId);
      await client.query('COMMIT');
      const token = this.auth.issue({ role: 'STUDENT', sub: teamId, teamId, sessionId });
      return { sessionId, teamId, token, created };
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        discard = true;
      }
      if (error instanceof DatabaseError && error.code === '23505') throw new ConflictException();
      throw error;
    } finally {
      client.release(discard);
    }
  }

  private async register(client: PoolClient, code: string, name: string, commandId: string) {
    const { rows: [room] } = await client.query<{ id: string; status: string; phase: string }>(
      `SELECT s.id, s.status, p.phase FROM sessions s
       JOIN session_projections p ON p.session_id=s.id WHERE s.code=$1 FOR UPDATE OF s,p`, [code],
    );
    if (!room) throw new NotFoundException();
    const sessionId = room.id;
    if (room.status !== 'LOBBY' || room.phase !== 'LOBBY') throw new ConflictException();

    // Only the original request can reclaim a team. Its name alone is public.
    const { rows: [previous] } = await client.query<{ id: string; name: string }>(
      `SELECT t.id, t.name FROM domain_events e
       JOIN teams t ON t.session_id=e.session_id AND t.id=e.actor_id
       WHERE e.command_id=$1 AND e.session_id=$2 AND e.event_type='TeamJoined'
         AND e.actor_role='STUDENT'`, [commandId, sessionId],
    );
    if (previous) {
      if (previous.name !== name) throw new ConflictException();
      return { sessionId, teamId: previous.id, created: false };
    }

    const { rows: [team] } = await client.query<{ id: string }>(
      'INSERT INTO teams(session_id,name) VALUES ($1,$2) RETURNING id', [sessionId, name],
    );
    const teamId = team.id;
    await client.query(
      `WITH updated AS (
         UPDATE session_projections SET team_count=team_count+1,
           last_sequence_number=last_sequence_number+1, updated_at=now()
         WHERE session_id=$1 RETURNING session_id, last_sequence_number
       )
       INSERT INTO domain_events(session_id,sequence_number,command_id,event_type,payload,actor_role,actor_id)
       SELECT session_id,last_sequence_number,$2,'TeamJoined',$3,'STUDENT',$4 FROM updated`,
      [sessionId, commandId, { teamId, teamName: name }, teamId],
    );
    await client.query(
      'INSERT INTO leaderboard_projections(session_id,team_id,team_name) VALUES ($1,$2,$3)',
      [sessionId, teamId, name],
    );
    return { sessionId, teamId, created: true };
  }

  private parameters(sessionId: string, user: Principal) {
    return [sessionId, user.role === 'TEACHER' ? user.sub : null,
      user.role === 'STUDENT' ? user.sessionId : null, user.role === 'STUDENT' ? user.teamId : null];
  }

  private authorized<T extends SessionState & { allowed: boolean }>(row: T | undefined) {
    if (!row) throw new NotFoundException();
    const { allowed, ...state } = row;
    if (!allowed) throw new ForbiddenException();
    return state;
  }

  async state(sessionId: string, user: Principal): Promise<SessionState> {
    const { rows } = await this.pool.query<SessionState & { allowed: boolean }>(
      stateSql, this.parameters(sessionId, user));
    return this.authorized(rows[0]);
  }

  async teams(state: SessionState) {
    const { rows } = await this.pool.query<TeamRow>(teamsSql, [state.sessionId, state.currentRoundNumber]);
    return rows;
  }

  async latestStart(sessionId: string) {
    const { rows } = await this.pool.query<{ payload: RoundStarted['payload'] }>(
      `SELECT payload FROM domain_events WHERE session_id=$1 AND event_type='RoundStarted'
       ORDER BY sequence_number DESC LIMIT 1`, [sessionId]);
    return rows[0]?.payload;
  }

  // Server-side only: challenge ids reveal the answer. Ordered from first to latest round.
  async playedChallenges(sessionId: string) {
    const { rows } = await this.pool.query<{ id: string }>(
      `SELECT payload->>'challengeId' AS id FROM domain_events
       WHERE session_id=$1 AND event_type='RoundStarted' ORDER BY sequence_number`, [sessionId]);
    return rows.map(row => row.id);
  }

  // Check ownership, revision and retry identity even when team projections are cached.
  async commandState(sessionId: string, user: Principal, commandId: string) {
    const { rows } = await this.pool.query<SessionState & {
      allowed: boolean; previous: PreviousCommand | null;
    }>({
      name: 'command-state',
      text: `SELECT s.*, row_to_json(retry) AS previous
        FROM (${stateSql}) s LEFT JOIN (
          SELECT e.event_type AS type,e.actor_id AS actor,e.actor_role AS role,e.session_id AS session,
            e.payload,coalesce(max(c.sequence_number),e.sequence_number) AS last,
            coalesce(bool_or(c.event_type='SessionFinished'),false) AS finished
          FROM domain_events e LEFT JOIN domain_events c ON c.parent_command_id=e.command_id
          WHERE e.command_id=$5 GROUP BY e.id
        ) retry ON true`,
      values: [...this.parameters(sessionId, user), commandId],
    });
    const { previous, ...state } = this.authorized(rows[0]);
    return { state, previous };
  }
}
