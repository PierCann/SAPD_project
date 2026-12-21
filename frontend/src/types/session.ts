// Contratti con il backend: REST in backend/src/modules/transport/sessions.controller.ts,
// Socket.IO in game-pipeline.ts e room-observers.ts (docs/ARCHITECTURE.md §6).

/** Fasi della partita (pattern State). */
export type SessionPhase = 'LOBBY' | 'ACTIVE' | 'ROUND_ENDED' | 'SESSION_FINISHED';

/** Tipologie di sfida del catalogo (Factory Method). */
export type ChallengeType = 'RICONOSCI_PATTERN' | 'TROVA_ERRORE' | 'RUOLO_CLASSE';

/** Regole di punteggio (Strategy). Il server per ora usa sempre EXACT. */
export type ScoringRule = 'EXACT' | 'PARTIAL' | 'SPEED_BONUS';

/** Impostazioni del round. Il server non le riceve ancora. */
export interface SessionConfig {
  challengeType: ChallengeType;
  scoringRule: ScoringRule;
  /** Bonus per risposte giuste consecutive (Decorator). */
  streakBonus: boolean;
}

/** Risposta di POST /api/sessions. */
export interface Room {
  sessionId: string;
  code: string;
}

export interface Team {
  teamId: string;
  teamName: string;
}

export interface Progress {
  received: number;
  total: number;
}

export interface LeaderboardEntry extends Team {
  score: number;
  /** Punti presi nell'ultimo round. */
  lastRoundDelta: number;
}

export interface AnswerOption {
  id: string;
  text: string;
}

/** Parte pubblica della domanda. */
export interface Question {
  challengeType: ChallengeType;
  question: string;
  snippet: string | null;
  options: AnswerOption[];
}

export interface Solution {
  answerId: string;
  explanation: string;
}

/** Durata fissata dal server (backend/src/modules/transport/round-source.ts). */
export const ROUND_MS = 30000;

/**
 * Stato della partita: session:sync lo restituisce completo, gli eventi lo aggiornano.
 * La domanda manca se ci si collega a round chiuso; soluzione e classifica mancano a round aperto.
 */
export interface RoomState extends Partial<Question>, Partial<Solution> {
  sessionId: string;
  phase: SessionPhase;
  currentRoundNumber: number;
  lastSequenceNumber: number;
  /** Scadenza del round, in millisecondi. */
  expiresAt: number | null;
  teams: Team[];
  leaderboard?: LeaderboardEntry[];
  /** Solo per il docente. */
  progress?: Progress;
  /** Solo per la squadra: ha già risposto in questo round. */
  answered?: boolean;
}

export interface TeamJoinedEvent extends Team {
  lastSequenceNumber: number;
}

export interface RoundStartedEvent extends Question {
  lastSequenceNumber: number;
  roundNumber: number;
  expiresAt: number;
}

export interface AnswerProgressEvent extends Progress {
  roundNumber: number;
}

export interface RoundEndedEvent extends Solution {
  lastSequenceNumber: number;
  leaderboard: LeaderboardEntry[];
}

export interface SessionFinishedEvent {
  lastSequenceNumber: number;
}

/** Risposta del server a un comando Socket.IO. */
export type CommandAck = { ok: true; lastSequenceNumber: number } | { ok: false; error: string };

/** Risposta di GET /api/sessions/:id/replay. */
export interface ReplayEvent {
  sequenceNumber: number;
  type: 'TeamJoined' | 'RoundStarted' | 'AnswerSubmitted' | 'ScoreUpdated' | 'RoundEnded' | 'SessionFinished';
  payload: {
    teamId?: string; teamName?: string; roundNumber?: number; challengeId?: string;
    answerId?: string; isCorrect?: boolean; delta?: number;
  };
  occurredAt: string;
}

export interface ReplayData {
  events: ReplayEvent[];
  statistics: { teamCount: number; rounds: { roundNumber: number; submitted: number; correct: number }[] };
}
