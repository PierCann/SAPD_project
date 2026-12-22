import { ReplayQueryHandler } from './modules/replay-analytics/replay-data';
import { EVENT_STORE, type EventStorePort } from './modules/event-store/event-store.port';
import { DynamicModule, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { JwtModule } from '@nestjs/jwt';
import { AuthService } from './modules/sessions/auth.service';
import { SessionsService } from './modules/sessions/sessions.service';
import { SessionsController } from './modules/transport/sessions.controller';
import { GameGateway } from './modules/transport/game.gateway';
import { GamePipeline } from './modules/transport/game-pipeline';
import { CHALLENGE_CATALOG } from './modules/game-engine/catalogo/challenge-catalog.port';
import { JsonCatalogAdapter } from './modules/game-engine/catalogo/json-catalog.adapter';
import { RoundSource } from './modules/transport/round-source';
import { ReplayController } from './modules/transport/replay.controller';
import { EventStoreModule } from './modules/event-store/event-store.module';
import { AppConfig } from './config';
import { HealthController } from './modules/transport/health.controller';

const sensitive = ['password', 'authorization', 'token', 'jwt', 'secret', 'commandId', 'challengeId', 'catalogEntry'];
export const redact = sensitive.flatMap(key => [key, `*.${key}`, `*.*.${key}`, `*.*.*.${key}`]);

@Module({
  controllers: [HealthController, SessionsController, ReplayController],
  providers: [AuthService, SessionsService, GamePipeline, GameGateway, RoundSource, {
    provide: CHALLENGE_CATALOG, useFactory: () => new JsonCatalogAdapter(),
  }, {
    provide: ReplayQueryHandler, inject: [EVENT_STORE],
    useFactory: (store: EventStorePort) => new ReplayQueryHandler(store),
  }],
})
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        EventStoreModule.register(config.databaseUrl),
        JwtModule.register({
          secret: config.jwtSecret,
          signOptions: { algorithm: 'HS256', expiresIn: config.jwtExpiresIn },
          verifyOptions: { algorithms: ['HS256'] },
        }),
        LoggerModule.forRoot({
          pinoHttp: {
            level: config.logLevel,
            redact,
            serializers: {
              req: req => ({ id: req.id, method: req.method, path: req.url?.split('?')[0] }),
            },
          },
        }),
      ],
    };
  }
}
