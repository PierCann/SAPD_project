// ATTENZIONE: per il momento tutti i dati del frontend sono statici e di esempio.
// I valori finti stanno in state/mockLobby.ts; questi tipi descrivono solo la forma attesa.

// Tipi ricavati dallo schema del database di Pierpaolo (backend/db/schema.sql)
// e dai contratti di docs/ARCHITECTURE.md §6. Quando il backend esporrà
// GET /api/sessions/:id/state e gli eventi Socket.IO, questi tipi vanno
// allineati ai DTO veri.

/** Fasi della partita (pattern State, docs/ARCHITECTURE.md §7). */
export type SessionPhase = 'LOBBY' | 'ROUND_ACTIVE' | 'ROUND_ENDED' | 'FINISHED';

/** Tipologie di sfida (Factory Method). */
export type ChallengeType = 'RECOGNIZE_PATTERN' | 'FIND_BUG' | 'CLASS_ROLE';

/** Regole di punteggio (Strategy). */
export type ScoringRule = 'EXACT' | 'PARTIAL' | 'SPEED_BONUS';

/** Contenuto della colonna sessions.config (jsonb). */
export interface SessionConfig {
  challengeType: ChallengeType;
  scoringRule: ScoringRule;
  /** Bonus per risposte giuste consecutive (Decorator). */
  streakBonus: boolean;
}

/** Tabella sessions. */
export interface Session {
  id: string;
  code: string;
  status: SessionPhase;
  config: SessionConfig;
}

/** Tabella teams. */
export interface Team {
  id: string;
  sessionId: string;
  name: string;
  joinedAt: string;
}

/** Tabella session_projections. */
export interface SessionProjection {
  sessionId: string;
  phase: SessionPhase;
  currentRoundNumber: number;
  lastSequenceNumber: number;
  expiresAt: string | null;
  teamCount: number;
}

/** Riga della tabella leaderboard_projections. */
export interface LeaderboardEntry {
  teamId: string;
  teamName: string;
  score: number;
  correctStreak: number;
  lastRoundDelta: number;
}
