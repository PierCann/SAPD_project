import { Controller, Get, Inject, Param, ParseUUIDPipe, Req, UseGuards } from '@nestjs/common';
import { EVENT_STORE, type EventStorePort } from '../event-store/event-store.port';
import { replayData, type ReplaySnapshot } from '../replay-analytics/replay-data';
import { Pool } from 'pg';
import { AuthService, type Principal } from '../sessions/auth.service';
import { SessionsService } from '../sessions/sessions.service';
import { JwtGuard } from './sessions.controller';

@Controller('sessions')
@UseGuards(JwtGuard)
export class ReplayController {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionsService,
    private readonly pool: Pool, @Inject(EVENT_STORE) private readonly store: EventStorePort) {}

  @Get(':id/replay')
  async replay(@Param('id', ParseUUIDPipe) id: string, @Req() req: { user: Principal }) {
    this.auth.requireRole(req.user, 'TEACHER');
    const state = await this.sessions.state(id, req.user);
    const snapshots = await this.pool.query<ReplaySnapshot>(
      `SELECT round_number AS "roundNumber", sequence_number AS "sequenceNumber", state_snapshot AS state
       FROM round_snapshots WHERE session_id=$1 AND sequence_number<=$2 ORDER BY sequence_number`,
      [id, state.lastSequenceNumber]);
    return replayData(this.store, state.sessionId, state.lastSequenceNumber, snapshots.rows);
  }
}
