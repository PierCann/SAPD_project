import { DynamicModule, Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { Pool } from 'pg';
import { AppConfig } from './config';
import { HealthController } from './modules/transport/health.controller';

const sensitive = ['password', 'authorization', 'token', 'jwt', 'secret'];
export const redact = sensitive.flatMap(key => [key, `*.${key}`, `*.*.${key}`, `*.*.*.${key}`]);

@Module({ controllers: [HealthController] })
export class AppModule implements OnApplicationShutdown {
  constructor(private readonly pool: Pool) {}

  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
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
      providers: [{
        provide: Pool,
        useFactory: () => {
          const pool = new Pool({
            connectionString: config.databaseUrl,
            max: 5,
            connectionTimeoutMillis: 3000,
            query_timeout: 3000,
          });
          pool.on('error', () => Logger.error('Idle PostgreSQL connection lost', 'Pool'));
          return pool;
        },
      }],
    };
  }

  onApplicationShutdown() {
    return this.pool.end();
  }
}
