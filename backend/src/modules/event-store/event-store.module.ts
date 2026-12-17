import { DynamicModule, Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';
import { EVENT_STORE } from './event-store.port';
import { PostgresEventStoreAdapter } from './postgres-event-store.adapter';

@Module({
  providers: [{ provide: EVENT_STORE, useClass: PostgresEventStoreAdapter }],
  exports: [EVENT_STORE, Pool],
})
export class EventStoreModule implements OnApplicationShutdown {
  constructor(private readonly pool: Pool) {}

  static register(databaseUrl: string): DynamicModule {
    return {
      module: EventStoreModule,
      providers: [{
        provide: Pool,
        useFactory: () => {
          const pool = new Pool({
            connectionString: databaseUrl,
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
