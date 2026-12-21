import type { Room } from '../types/session';

// Accesso e partita del docente restano nella scheda del browser: sopravvivono al ricaricamento
// e spariscono quando la scheda si chiude. Il codice va conservato qui perché
// il server lo restituisce solo alla creazione della partita.
const TOKEN = 'pattern-arena.docente.token';
const ROOM = 'pattern-arena.docente.partita';

export const loadToken = () => sessionStorage.getItem(TOKEN);
export const saveToken = (token: string) => sessionStorage.setItem(TOKEN, token);
export const clearToken = () => sessionStorage.removeItem(TOKEN);

export function loadRoom(): Room | null {
  try {
    const room = JSON.parse(sessionStorage.getItem(ROOM) ?? 'null') as Partial<Room> | null;
    return typeof room?.sessionId === 'string' && typeof room.code === 'string'
      ? { sessionId: room.sessionId, code: room.code } : null;
  } catch {
    return null;
  }
}
export const saveRoom = (room: Room) => sessionStorage.setItem(ROOM, JSON.stringify(room));
export const clearRoom = () => sessionStorage.removeItem(ROOM);
