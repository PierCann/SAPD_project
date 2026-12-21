export type TipoSfida = 'RICONOSCI_PATTERN' | 'TROVA_ERRORE' | 'RUOLO_CLASSE';

export type IdOpzione = 'A' | 'B' | 'C' | 'D';

export interface Opzione {
  id: IdOpzione;
  testo: string;
}

export interface Sfida {
  id: string;
  versione: number;
  tipo: TipoSfida;
  pattern: string;
  difficolta: 1 | 2 | 3;
  testo: string;
  codice?: { linguaggio: string; sorgente: string };

  opzioni: [Opzione, Opzione, Opzione, Opzione];

  rispostaCorrettaId: IdOpzione;
  spiegazione: string;
}

export type SfidaPubblica = Omit<Sfida, 'rispostaCorrettaId' | 'spiegazione'>;

export const ID_OPZIONI: readonly IdOpzione[] = ['A', 'B', 'C', 'D'];
export const TIPI_SFIDA: readonly TipoSfida[] = [
  'RICONOSCI_PATTERN',
  'TROVA_ERRORE',
  'RUOLO_CLASSE',
];

export function aSfidaPubblica(sfida: Sfida): SfidaPubblica {
  const { rispostaCorrettaId, spiegazione, ...pubblica } = sfida;
  return pubblica;
}
