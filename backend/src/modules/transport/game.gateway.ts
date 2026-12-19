import { ForbiddenException, Logger, UnauthorizedException } from '@nestjs/common';
import { WebSocketGateway, type OnGatewayConnection, type OnGatewayInit } from '@nestjs/websockets';
import { isUUID } from 'class-validator';
import type { Server, Socket } from 'socket.io';
import { DomainError } from '../../shared/domain';
import { AuthService } from '../sessions/auth.service';
import { SessionsService } from '../sessions/sessions.service';
import { messages, parseMessage, type Ack, type Message } from './game-messages';
import { GamePipeline } from './game-pipeline';

@WebSocketGateway()
export class GameGateway implements OnGatewayInit, OnGatewayConnection {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionsService,
    private readonly pipeline: GamePipeline) {}

  afterInit(io: Server) {
    this.pipeline.bind(io);
    io.use(async (socket, next) => {
      try {
        const { token, sessionId } = socket.handshake.auth;
        if (typeof token !== 'string' || typeof sessionId !== 'string' || !isUUID(sessionId, '4')) {
          throw new UnauthorizedException();
        }
        const { user, expiresAt } = this.auth.verifyToken(token);
        const state = await this.sessions.state(sessionId, user);
        socket.data = { token, sessionId: state.sessionId, teacher: user.role === 'TEACHER', expiresAt };
        next();
      } catch {
        next(new Error('UNAUTHORIZED'));
      }
    });
  }

  handleConnection(socket: Socket) {
    const { token, sessionId, teacher, expiresAt } = socket.data as {
      token: string; sessionId: string; teacher: boolean; expiresAt: number;
    };
    void socket.join(teacher ? ['session:' + sessionId, 'teacher:' + sessionId] : ['session:' + sessionId]);
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, expiresAt - Date.now()));
    socket.once('disconnect', () => clearTimeout(expiry));
    for (const name of Object.keys(messages) as Message['name'][]) {
      socket.on(name, async (raw: unknown, callback: unknown) => {
        if (typeof callback !== 'function') return;
        let sent = false;
        const ack: Ack = result => {
          sent = true;
          callback(result);
        };
        try {
          const message = parseMessage(name, raw);
          if (message.body.sessionId !== sessionId) throw new ForbiddenException();
          const user = this.auth.authenticate(token);
          if (name !== 'session:sync') {
            this.auth.requireRole(user, name === 'command:submit_answer' ? 'STUDENT' : 'TEACHER');
          }
          await this.pipeline.run(message, token, ack);
        } catch (error) {
          if (sent) {
            Logger.error('Post-commit notification failed', 'GameGateway');
            return;
          }
          const code = error instanceof DomainError ? error.code :
            error instanceof ForbiddenException ? 'FORBIDDEN' :
            error instanceof UnauthorizedException ? 'UNAUTHORIZED' : 'COMMAND_FAILED';
          ack({ ok: false, error: code });
        }
      });
    }
  }
}
