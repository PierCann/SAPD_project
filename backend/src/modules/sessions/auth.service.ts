import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { isUUID } from 'class-validator';
import { verify } from 'argon2';
import { Pool } from 'pg';
import type { Role } from '../../shared/domain';

export type Principal =
  | { role: 'TEACHER'; sub: string }
  | { role: 'STUDENT'; sub: string; sessionId: string; teamId: string };

@Injectable()
export class AuthService {
  constructor(private readonly pool: Pool, private readonly jwt: JwtService) {}

  async login(email: string, password: string) {
    const { rows: [teacher] } = await this.pool.query<{ id: string; password_hash: string }>(
      'SELECT id, password_hash FROM teachers WHERE email=$1', [email.toLowerCase()],
    );
    if (!teacher || !await verify(teacher.password_hash, password)) throw new UnauthorizedException();
    return { token: this.issue({ role: 'TEACHER', sub: teacher.id }) };
  }

  issue(user: Principal) {
    return this.jwt.sign(user);
  }

  authenticate(token: string): Principal {
    return this.verifyToken(token).user;
  }

  verifyToken(token: string): { user: Principal; expiresAt: number } {
    try {
      const claims = this.jwt.verify<Record<string, unknown>>(token);
      const { sub, role, sessionId, teamId, exp } = claims;
      if (typeof sub === 'string' && isUUID(sub) && typeof exp === 'number') {
        const expiresAt = exp * 1000;
        if (role === 'TEACHER') return { user: { role, sub }, expiresAt };
        if (role === 'STUDENT' && teamId === sub && typeof sessionId === 'string' && isUUID(sessionId)) {
          return { user: { role, sub, teamId, sessionId }, expiresAt };
        }
      }
    } catch {
      // Invalid signatures and expired tokens share the same public error.
    }
    throw new UnauthorizedException();
  }

  requireRole(user: Principal, role: Role) {
    if (user.role !== role) throw new ForbiddenException();
  }
}
