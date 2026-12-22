export type ChallengeType = 'RICONOSCI_PATTERN' | 'TROVA_ERRORE' | 'RUOLO_CLASSE';

export type OptionId = 'A' | 'B' | 'C' | 'D';

export interface AnswerOption {
  id: OptionId;
  testo: string;
}

export interface ChallengeData {
  id: string;
  versione: number;
  tipo: ChallengeType;
  pattern: string;
  difficolta: 1 | 2 | 3;
  testo: string;
  codice?: { linguaggio: string; sorgente: string };

  opzioni: [AnswerOption, AnswerOption, AnswerOption, AnswerOption];

  rispostaCorrettaId: OptionId;
  spiegazione: string;
}

export type PublicChallengeData = Omit<ChallengeData, 'rispostaCorrettaId' | 'spiegazione'>;

export const OPTION_IDS: readonly OptionId[] = ['A', 'B', 'C', 'D'];
export const CHALLENGE_TYPES: readonly ChallengeType[] = [
  'RICONOSCI_PATTERN',
  'TROVA_ERRORE',
  'RUOLO_CLASSE',
];

export function toPublicChallenge(sfida: ChallengeData): PublicChallengeData {
  const { rispostaCorrettaId, spiegazione, ...pubblica } = sfida;
  return pubblica;
}
