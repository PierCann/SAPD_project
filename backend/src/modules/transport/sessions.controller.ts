import {
  Body, CanActivate, Controller, ExecutionContext, Get, HttpCode, Injectable, Param,
  ParseUUIDPipe, Post, Req, Res, UseGuards,
} from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import { AuthService, type Principal } from '../sessions/auth.service';
import { SessionsService } from '../sessions/sessions.service';
import type { ServerResponse } from 'node:http';
import { GamePipeline } from './game-pipeline';

class LoginDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @Length(1, 1024)
  password!: string;
}

class JoinDto {
  @IsUUID('4')
  commandId!: string;

  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @Length(1, 64)
  @Matches(/^[^\x00-\x1f\x7f]+$/)
  teamName!: string;
}

interface AuthenticatedRequest {
  headers: { authorization?: string };
  user: Principal;
}

@Injectable()
export class JwtGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    req.user = this.auth.authenticate(token ?? '');
    return true;
  }
}

@Controller()
export class SessionsController {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionsService,
    private readonly pipeline: GamePipeline) {}

  @Post('auth/login')
  @HttpCode(200)
  login(@Body() body: LoginDto) {
    return this.auth.login(body.email, body.password);
  }

  @Post('sessions')
  @UseGuards(JwtGuard)
  create(@Req() req: AuthenticatedRequest) {
    return this.sessions.create(req.user);
  }

  @Post('sessions/:code/join')
  join(@Param('code') code: string, @Body() body: JoinDto, @Res() response: ServerResponse) {
    return this.pipeline.join(code, body.teamName, body.commandId, result => {
      response.writeHead(201, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(result));
    });
  }

  @Get('sessions/:id/state')
  @UseGuards(JwtGuard)
  state(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.sessions.state(id, req.user);
  }
}
