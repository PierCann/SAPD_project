export type ChallengeType = 'RICONOSCI_PATTERN' | 'TROVA_ERRORE' | 'RUOLO_CLASSE';

export type OptionId = 'A' | 'B' | 'C' | 'D';

export interface AnswerOption {
  id: OptionId;
  testo: string;
}

interface ChallengeBase {
  id: string;
  versione: number;
  tipo: ChallengeType;
  pattern: string;
  difficolta: 1 | 2 | 3;
  testo: string;
  codice?: { linguaggio: string; sorgente: string };

  opzioni: [AnswerOption, AnswerOption, AnswerOption, AnswerOption];

  spiegazione: string;
}

export type AnswerMode = 'SINGLE' | 'MULTIPLE';

// Senza answerMode la sfida ha una sola risposta corretta.
export type ChallengeData = ChallengeBase & (
  | { answerMode?: 'SINGLE'; rispostaCorrettaId: OptionId }
  | { answerMode: 'MULTIPLE'; risposteCorretteIds: OptionId[] }
);

export type PublicChallengeData = Omit<ChallengeBase, 'spiegazione'> & { answerMode?: AnswerMode };

export const OPTION_IDS: readonly OptionId[] = ['A', 'B', 'C', 'D'];
export const CHALLENGE_TYPES: readonly ChallengeType[] = [
  'RICONOSCI_PATTERN',
  'TROVA_ERRORE',
  'RUOLO_CLASSE',
];

export function toPublicChallenge(sfida: ChallengeData): PublicChallengeData {
  // Solo i campi elencati: soluzione e spiegazione non possono finire tra quelli pubblici.
  const { id, versione, tipo, pattern, difficolta, testo, codice, opzioni, answerMode } = sfida;
  return { id, versione, tipo, pattern, difficolta, testo, codice, opzioni, answerMode };
}
