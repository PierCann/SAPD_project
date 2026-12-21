import { validateConfig } from '../src/config';

const local = {
  JWT_SECRET: 'test',
  POSTGRES_USER: 'a@b',
  POSTGRES_PASSWORD: 'p:/?#%',
  POSTGRES_DB: 'db name',
};

it('uses local defaults and escapes credentials and database name', () => {
  expect(validateConfig(local)).toMatchObject({
    port: 3000,
    logLevel: 'info',
    databaseUrl: 'postgresql://a%40b:p%3A%2F%3F%23%25@127.0.0.1:5432/db%20name',
  });
});

it('accepts Docker configuration without local credentials', () => {
  const databaseUrl = 'postgres://postgres:5432/arena';
  expect(validateConfig({
    JWT_SECRET: 'test', DATABASE_URL: databaseUrl, PORT: '4000', LOG_LEVEL: 'warn',
  })).toMatchObject({ databaseUrl, port: 4000, logLevel: 'warn' });
});

it('rejects short production keys and accepts a custom expiry in seconds', () => {
  expect(() => validateConfig({ ...local, NODE_ENV: 'production' })).toThrow('JWT_SECRET');
  expect(validateConfig({ ...local, JWT_EXPIRES_IN: '120' }).jwtExpiresIn).toBe(120);
});

it.each([
  ['JWT_EXPIRES_IN', '0'], ['JWT_EXPIRES_IN', '1h'], ['JWT_EXPIRES_IN', '86401'],
  ['JWT_SECRET', ' '], ['PORT', '0'], ['PORT', '3.2'], ['POSTGRES_PORT', '65536'],
  ['LOG_LEVEL', 'unknown'], ['DATABASE_URL', 'https://example.org'], ['POSTGRES_PASSWORD', ''],
])('rejects invalid %s', (key, value) => {
  expect(() => validateConfig({ ...local, [key]: value })).toThrow(key);
});
