// Contratti con il backend: REST in backend/src/modules/transport/sessions.controller.ts,
// Socket.IO in game-pipeline.ts e room-observers.ts (docs/ARCHITECTURE.md §6).

/** Fasi della partita (pattern State). */
export type SessionPhase = 'LOBBY' | 'ACTIVE' | 'ROUND_ENDED' | 'SESSION_FINISHED';

/** Tipologie di sfida del catalogo (Factory Method). */
export type ChallengeType = 'RICONOSCI_PATTERN' | 'TROVA_ERRORE' | 'RUOLO_CLASSE';

/** Una sola risposta giusta, oppure più di una. */
export type AnswerMode = 'SINGLE' | 'MULTIPLE';

/** Regole di punteggio (Strategy). */
export type ScoringRule = 'EXACT' | 'PARTIAL' | 'SPEED_BONUS';

/** Regole di un round: il docente le sceglie con command:start_round, il server le rimanda a tutti. */
export interface RoundRules {
  scoringRule: ScoringRule;
  /** 50 punti in più dalla terza risposta giusta di fila (Decorator). */
  streakBonus: boolean;
  /** 30 punti in più alla prima squadra che risponde giusto (Decorator). */
  firstCorrectBonus: boolean;
}

/** Impostazioni del prossimo round. Senza tipo di sfida il server pesca da tutto il catalogo. */
export interface RoundConfig extends RoundRules {
  challengeType?: ChallengeType;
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
  /** Se manca, la risposta giusta è una sola. */
  answerMode?: AnswerMode;
  question: string;
  snippet: string | null;
  options: AnswerOption[];
}

/** A seconda della domanda c'è answerId oppure answerIds, mai entrambi. */
export interface Solution {
  answerId?: string;
  answerIds?: string[];
  explanation: string;
}

/** Durate fissate dal server (backend/src/modules/transport/round-source.ts). */
export const ROUND_MS: Record<AnswerMode, number> = { SINGLE: 30000, MULTIPLE: 45000 };

/**
 * Stato della partita: session:sync lo restituisce completo, gli eventi lo aggiornano.
 * La domanda manca se ci si collega a round chiuso; soluzione e classifica mancano a round aperto.
 */
export interface RoomState extends Partial<Question>, Partial<Solution>, Partial<RoundRules> {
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

export interface RoundStartedEvent extends Question, RoundRules {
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
    teamId?: string; teamName?: string; roundNumber?: number;
    answerId?: string; answerIds?: string[]; isCorrect?: boolean; delta?: number;
    /** Quante risposte giuste valgono, tolte quelle sbagliate. Mancano nelle partite più vecchie. */
    correct?: number; total?: number;
  };
  occurredAt: string;
}

export interface ReplayData {
  events: ReplayEvent[];
  statistics: { teamCount: number; rounds: { roundNumber: number; submitted: number; correct: number; partial: number }[] };
}
