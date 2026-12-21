import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import pino from 'pino';
import request from 'supertest';
import { AppModule, redact } from '../src/app.module';
import { configureApp } from '../src/main';

let app: INestApplication;
const pool = { query: jest.fn(), end: jest.fn() };

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.register({
      databaseUrl: 'postgres://localhost/test', jwtSecret: 'test', jwtExpiresIn: 3600, port: 3000, logLevel: 'silent',
    })],
  }).overrideProvider(Pool).useValue(pool).compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
});

afterAll(async () => {
  await app.close();
  expect(pool.end).toHaveBeenCalledTimes(1);
});

it('checks PostgreSQL under the API prefix only', async () => {
  pool.query.mockResolvedValueOnce({ rows: [{}] });
  await request(app.getHttpServer()).get('/health').expect(404);
  await request(app.getHttpServer()).get('/api/health').expect(200, { status: 'ok', database: 'up' });
  expect(pool.query).toHaveBeenCalledWith('SELECT 1');
});

it('reports an outage without exposing driver errors', async () => {
  pool.query.mockRejectedValueOnce(new Error('private details'));
  await request(app.getHttpServer()).get('/api/health').expect(503, { status: 'error', database: 'down' });
});

it('redacts sensitive JSON fields', () => {
  const write = jest.fn();
  pino({ redact }, { write }).info({
    password: 'private', req: { headers: { authorization: 'private' } },
    body: { token: 'private', jwt: 'private', secret: 'private' },
  });
  expect(write).toHaveBeenCalledWith(expect.stringContaining('[Redacted]'));
  expect(write.mock.calls[0][0]).not.toContain('private');
});
