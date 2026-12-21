import { Controller, Get, Param, ParseUUIDPipe, Req, UseGuards } from '@nestjs/common';
import { ReplayQueryHandler } from '../replay-analytics/replay-data';
import { AuthService, type Principal } from '../sessions/auth.service';
import { SessionsService } from '../sessions/sessions.service';
import { JwtGuard } from './sessions.controller';

@Controller('sessions')
@UseGuards(JwtGuard)
export class ReplayController {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionsService,
    private readonly query: ReplayQueryHandler) {}

  @Get(':id/replay')
  async replay(@Param('id', ParseUUIDPipe) id: string, @Req() req: { user: Principal }) {
    this.auth.requireRole(req.user, 'TEACHER');
    const state = await this.sessions.state(id, req.user);
    return this.query.execute(state.sessionId, state.lastSequenceNumber);
  }
}
