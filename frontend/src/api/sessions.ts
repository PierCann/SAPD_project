import type { ReplayData, Room } from '../types/session';
import { request } from './http';

export async function login(email: string, password: string): Promise<string> {
  const { token } = await request<{ token: string }>('auth/login', { method: 'POST', body: { email, password } });
  return token;
}

export function createRoom(token: string): Promise<Room> {
  return request<Room>('sessions', { method: 'POST', token });
}

/** Ripetere la richiesta con lo stesso commandId restituisce la stessa squadra. */
export function joinRoom(code: string, teamName: string, commandId: string) {
  return request<{ sessionId: string; teamId: string; token: string }>(
    `sessions/${encodeURIComponent(code)}/join`, { method: 'POST', body: { teamName, commandId } });
}

/** Fallisce con ApiError: 401 accesso scaduto, 403 o 404 partita non disponibile. */
export function checkRoom(token: string, sessionId: string): Promise<unknown> {
  return request(`sessions/${sessionId}/state`, { token });
}

export function getReplay(token: string, sessionId: string): Promise<ReplayData> {
  return request<ReplayData>(`sessions/${sessionId}/replay`, { token });
}

/**
 * Differenza in ms tra l'orologio del server e quello di questo dispositivo, dall'intestazione Date.
 * L'intestazione è precisa al secondo: sotto i 2 secondi si considera zero.
 */
export async function getClockOffset(): Promise<number> {
  const sent = Date.now();
  const response = await fetch('/api/health', { cache: 'no-store' });
  const server = Date.parse(response.headers.get('Date') ?? '');
  const offset = server + 500 - (sent + Date.now()) / 2;
  return Number.isFinite(offset) && Math.abs(offset) >= 2000 ? offset : 0;
}
