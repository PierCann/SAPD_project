import { DynamicModule, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { JwtModule } from '@nestjs/jwt';
import { AuthService } from './modules/sessions/auth.service';
import { SessionsService } from './modules/sessions/sessions.service';
import { SessionsController } from './modules/transport/sessions.controller';
import { EventStoreModule } from './modules/event-store/event-store.module';
import { AppConfig } from './config';
import { HealthController } from './modules/transport/health.controller';

const sensitive = ['password', 'authorization', 'token', 'jwt', 'secret'];
export const redact = sensitive.flatMap(key => [key, `*.${key}`, `*.*.${key}`, `*.*.*.${key}`]);

@Module({
  controllers: [HealthController, SessionsController],
  providers: [AuthService, SessionsService],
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
