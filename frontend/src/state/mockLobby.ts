// ATTENZIONE: DATI STATICI DI ESEMPIO, non vengono dal server e non vengono salvati.
// Servono a disegnare la lobby finché il backend non ha sessioni e Socket.IO.
// Simula l'evento event:team_joined: una squadra nuova ogni pochi secondi.
// Da sostituire con GET /api/sessions/:id/state + event:team_joined.

import { useEffect, useState } from 'react';
import type { Session, Team } from '../types/session';

const SESSION_ID = '00000000-0000-4000-8000-000000000001';

export const mockSession: Session = {
  id: SESSION_ID,
  code: 'QX7K4P',
  status: 'LOBBY',
  config: { challengeType: 'RECOGNIZE_PATTERN', scoringRule: 'EXACT', streakBonus: false },
};

const NAMES = [
  'I Singleton',
  'Banda dei Quattro',
  'Decoratori Anonimi',
  'Gli Osservatori',
  'Factory di Bari',
  'Strategia Vincente',
  'Adapter in Fuga',
];

const JOIN_EVERY_MS = 2600;

function team(index: number): Team {
  return {
    id: `00000000-0000-4000-8000-${String(index + 100).padStart(12, '0')}`,
    sessionId: SESSION_ID,
    name: NAMES[index],
    joinedAt: new Date().toISOString(),
  };
}

/** Squadre in lobby: parte con 2 e ne aggiunge una alla volta fino a esaurire i nomi. */
export function useMockTeams(): Team[] {
  const [teams, setTeams] = useState<Team[]>(() => [team(0), team(1)]);

  useEffect(() => {
    const timer = setInterval(() => {
      setTeams(current => {
        if (current.length >= NAMES.length) {
          clearInterval(timer);
          return current;
        }
        return [...current, team(current.length)];
      });
    }, JOIN_EVERY_MS);
    return () => clearInterval(timer);
  }, []);

  return teams;
}
