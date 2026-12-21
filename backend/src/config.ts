import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

type Environment = NodeJS.ProcessEnv;

function required(env: Environment, key: string): string {
  const value = env[key];
  if (!value?.trim()) throw new Error(`Missing ${key}`);
  return value;
}

function port(value: string, key: string): number {
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
    throw new Error(`Invalid ${key}`);
  }
  return Number(value);
}

function databaseUrl(env: Environment): string {
  if (env.DATABASE_URL !== undefined) {
    const url = URL.parse(env.DATABASE_URL);
    if (!url?.hostname || !['postgres:', 'postgresql:'].includes(url.protocol) || url.port === '0') {
      throw new Error('Invalid DATABASE_URL');
    }
    return env.DATABASE_URL;
  }

  const user = encodeURIComponent(required(env, 'POSTGRES_USER'));
  const password = encodeURIComponent(required(env, 'POSTGRES_PASSWORD'));
  const db = encodeURIComponent(required(env, 'POSTGRES_DB'));
  const dbPort = port(env.POSTGRES_PORT ?? '5432', 'POSTGRES_PORT');
  return `postgresql://${user}:${password}@127.0.0.1:${dbPort}/${db}`;
}

export function validateConfig(env: Environment) {
  const jwtSecret = required(env, 'JWT_SECRET');
  if (env.NODE_ENV === 'production' && Buffer.byteLength(jwtSecret.trim()) < 32) {
    throw new Error('Invalid JWT_SECRET');
  }
  const ttl = env.JWT_EXPIRES_IN ?? '3600';
  if (!/^[1-9]\d*$/.test(ttl) || Number(ttl) > 86400) {
    throw new Error('Invalid JWT_EXPIRES_IN');
  }
  const logLevel = env.LOG_LEVEL ?? 'info';
  if (!['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'].includes(logLevel)) {
    throw new Error('Invalid LOG_LEVEL');
  }
  return {
    port: port(env.PORT ?? '3000', 'PORT'),
    logLevel,
    jwtSecret,
    jwtExpiresIn: Number(ttl),
    databaseUrl: databaseUrl(env),
  };
}

export type AppConfig = ReturnType<typeof validateConfig>;

export function loadEnvironment(file = resolve(process.cwd(), '../.env')): Environment {
  if (process.env.NODE_ENV === 'production' || !existsSync(file)) return process.env;
  return { ...parseEnv(readFileSync(file, 'utf8')), ...process.env };
}

export function loadDatabaseUrl(file = resolve(process.cwd(), '../.env')): string {
  return databaseUrl(loadEnvironment(file));
}

export function loadConfig(): AppConfig {
  return validateConfig(loadEnvironment(resolve(__dirname, '../../.env')));
}
