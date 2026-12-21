import { Injectable } from '@nestjs/common';
import { DatabaseError, Pool, type PoolClient } from 'pg';
import { DomainError } from '../../shared/domain';
import {
  type AppendRequest, type AppendResult, type EventStorePort, type ProjectionUpdate,
  SequenceConflictError, type StoredEvent,
} from './event-store.port';
import { GameMemento, type JsonObject } from './game-memento';

const columns = `id, session_id AS "sessionId", sequence_number AS "sequenceNumber",
  coalesce(command_id, parent_command_id) AS "commandId", event_type AS type, payload,
  actor_role AS "actorRole", actor_id AS "actorId", occurred_at AS "occurredAt"`;

@Injectable()
export class PostgresEventStoreAdapter implements EventStorePort {
  constructor(private readonly pool: Pool) {}

  async append(request: AppendRequest): Promise<AppendResult> {
    const { sessionId, commandId, actorRole, actorId, firstSequenceNumber, snapshot } = request;
    const last = firstSequenceNumber + request.events.length - 1;
    if (snapshot && (snapshot.sessionId !== sessionId || snapshot.sequenceNumber !== last)) {
      throw new DomainError('INVALID_SNAPSHOT', 'Snapshot must match the end of the batch');
    }
    const [answer, score, state] = request.projections ?? [];
    if (!snapshot && request.events.length === 2 && request.events[0].type === 'AnswerSubmitted' &&
        request.events[1].type === 'ScoreUpdated' && request.projections?.length === 3 &&
        answer?.kind === 'answer' && score?.kind === 'score' && state?.kind === 'session' &&
        answer.teamId === actorId && score.teamId === actorId) {
      // One implicit PostgreSQL transaction per command. pg resolves after ReadyForQuery.
      try {
        const { rows } = await this.pool.query<StoredEvent>({
          name: 'append-answer',
          text: `WITH events AS (
            INSERT INTO domain_events
              (session_id, sequence_number, command_id, parent_command_id, event_type, payload, actor_role, actor_id)
            VALUES ($1,$2,$3,NULL,'AnswerSubmitted',$4,$5,$6),
                   ($1,$2::int+1,NULL,$3,'ScoreUpdated',$7,$5,$6)
            RETURNING ${columns}
          ), answer AS (
            INSERT INTO round_answer_projections
              (session_id, round_number, team_id, command_id, is_correct, points_earned)
            SELECT $1,$8,$6,$3,$9,$10 FROM events WHERE type='AnswerSubmitted'
          ), score AS (
            INSERT INTO leaderboard_projections
              (session_id, team_id, team_name, score, correct_streak, last_round_delta)
            VALUES ($1,$6,$11,$12,$13,$12)
            ON CONFLICT (session_id, team_id) DO UPDATE SET team_name=$11,
              score=leaderboard_projections.score+$12, correct_streak=$13, last_round_delta=$12, updated_at=now()
          ), state AS (
            INSERT INTO session_projections
              (session_id, phase, current_round_number, last_sequence_number, expires_at, team_count)
            VALUES ($1,$14,$15,$2::int+1,$16,$17)
            ON CONFLICT (session_id) DO UPDATE SET phase=$14, current_round_number=$15,
              last_sequence_number=$2::int+1, expires_at=$16, team_count=$17, updated_at=now()
          ) SELECT * FROM events ORDER BY "sequenceNumber"`,
          values: [sessionId, firstSequenceNumber, commandId, request.events[0].payload, actorRole,
            actorId, request.events[1].payload, answer.roundNumber, answer.isCorrect, answer.pointsEarned,
            score.teamName, score.delta, score.correctStreak, state.phase, state.currentRoundNumber,
            state.expiresAt, state.teamCount],
        });
        return { status: 'committed', events: rows };
      } catch (error) {
        return this.resolveConflict(this.pool, request, error);
      }
    }
    const client = await this.pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN');
      const events: StoredEvent[] = [];
      for (const [index, event] of request.events.entries()) {
        const result = await client.query<StoredEvent>(
          `INSERT INTO domain_events
            (session_id, sequence_number, command_id, parent_command_id, event_type, payload, actor_role, actor_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ${columns}`,
          [sessionId, firstSequenceNumber + index, index === 0 ? commandId : null,
            index === 0 ? null : commandId, event.type, event.payload, actorRole, actorId],
        );
        events.push(result.rows[0]);
      }
      for (const update of request.projections ?? []) {
        await this.project(client, sessionId, commandId, last, update);
      }
      if (snapshot) await this.insertSnapshot(client, snapshot);
      await client.query('COMMIT');
      return { status: 'committed', events };
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        discard = true;
        throw error;
      }
      return await this.resolveConflict(client, request, error);
    } finally {
      client.release(discard);
    }
  }

  private async resolveConflict(client: Pool | PoolClient, request: AppendRequest, error: unknown): Promise<AppendResult> {
    const { sessionId, commandId, actorRole, actorId } = request;
    if (!(error instanceof DatabaseError) || error.code !== '23505' ||
        error.table !== 'domain_events') throw error;

    // A retry can violate both keys. Check ownership before returning committed data.
    const { rows } = await client.query<StoredEvent>(
      `SELECT ${columns} FROM domain_events WHERE session_id=$1
         AND (command_id=$2 OR parent_command_id=$2) AND actor_role=$3 AND actor_id=$4
       ORDER BY sequence_number`, [sessionId, commandId, actorRole, actorId],
    );
    if (rows.length) return { status: 'duplicate', events: rows };
    if (error.constraint === 'events_sequence_key') throw new SequenceConflictError();
    throw new DomainError('COMMAND_CONFLICT', 'Command identifier already in use');
  }

  private async project(client: PoolClient, session: string, command: string, last: number, op: ProjectionUpdate) {
    switch (op.kind) {
      case 'phase':
        await client.query('UPDATE sessions SET status=$2, updated_at=now() WHERE id=$1', [session, op.phase]);
        if (op.phase === 'ACTIVE') {
          await client.query('UPDATE leaderboard_projections SET last_round_delta=0, updated_at=now() WHERE session_id=$1', [session]);
        } else {
          await client.query(
            `UPDATE leaderboard_projections l SET correct_streak=0, updated_at=now()
             WHERE session_id=$1 AND NOT EXISTS (SELECT 1 FROM round_answer_projections a
               WHERE a.session_id=l.session_id AND a.team_id=l.team_id AND a.round_number=$2)`,
            [session, op.roundNumber],
          );
        }
        break;
      case 'session':
        await client.query(
          `INSERT INTO session_projections
             (session_id, phase, current_round_number, last_sequence_number, expires_at, team_count)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (session_id) DO UPDATE SET phase=$2, current_round_number=$3,
             last_sequence_number=$4, expires_at=$5, team_count=$6, updated_at=now()`,
          [session, op.phase, op.currentRoundNumber, last, op.expiresAt, op.teamCount],
        );
        break;
      case 'score':
        await client.query(
          `INSERT INTO leaderboard_projections
             (session_id, team_id, team_name, score, correct_streak, last_round_delta)
           VALUES ($1,$2,$3,$4,$5,$4)
           ON CONFLICT (session_id, team_id) DO UPDATE SET team_name=$3,
             score=leaderboard_projections.score+$4, correct_streak=$5, last_round_delta=$4, updated_at=now()`,
          [session, op.teamId, op.teamName, op.delta, op.correctStreak],
        );
        break;
      case 'answer':
        await client.query(
          `INSERT INTO round_answer_projections
             (session_id, round_number, team_id, command_id, is_correct, points_earned)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [session, op.roundNumber, op.teamId, command, op.isCorrect, op.pointsEarned],
        );
    }
  }

  async readSnapshots(sessionId: string, through: number) {
    const { rows } = await this.pool.query<{
      round_number: number; sequence_number: number; state_snapshot: JsonObject;
    }>(
      `SELECT round_number, sequence_number, state_snapshot FROM round_snapshots
       WHERE session_id=$1 AND sequence_number<=$2 ORDER BY sequence_number`, [sessionId, through]);
    return rows.map(row => new GameMemento(sessionId, row.round_number, row.sequence_number, row.state_snapshot));
  }

  async readEvents(sessionId: string, afterSequenceNumber = 0) {
    const { rows } = await this.pool.query<StoredEvent>(
      `SELECT ${columns} FROM domain_events WHERE session_id=$1 AND sequence_number>$2
       ORDER BY sequence_number`, [sessionId, afterSequenceNumber],
    );
    return rows;
  }

  private async insertSnapshot(db: Pool | PoolClient, snapshot: GameMemento) {
    await db.query(
      `INSERT INTO round_snapshots (session_id, round_number, sequence_number, state_snapshot)
       VALUES ($1,$2,$3,$4)`,
      [snapshot.sessionId, snapshot.roundNumber, snapshot.sequenceNumber, snapshot.state],
    );
  }

  saveSnapshot(snapshot: GameMemento) {
    return this.insertSnapshot(this.pool, snapshot);
  }

  getByRound(sessionId: string, roundNumber: number) {
    return this.lookup(sessionId, 'round_number = $2', roundNumber);
  }

  findClosestAtOrBefore(sessionId: string, sequenceNumber: number) {
    return this.lookup(sessionId, 'sequence_number <= $2', sequenceNumber);
  }

  private async lookup(sessionId: string, filter: 'round_number = $2' | 'sequence_number <= $2', value: number) {
    const { rows: [row] } = await this.pool.query<{
      round_number: number; sequence_number: number; state_snapshot: JsonObject;
    }>(
      `SELECT round_number, sequence_number, state_snapshot FROM round_snapshots
       WHERE session_id=$1 AND ${filter} ORDER BY sequence_number DESC LIMIT 1`, [sessionId, value],
    );
    return row ? new GameMemento(sessionId, row.round_number, row.sequence_number, row.state_snapshot) : null;
  }
}
