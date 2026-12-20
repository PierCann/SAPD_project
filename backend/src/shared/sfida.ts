// Percorso nel repo: backend/src/shared/sfida.ts
//
// Formato di una sfida (domanda) di Pattern Arena.
// Regola: ogni sfida ha ESATTAMENTE 4 opzioni e UNA sola risposta corretta.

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
  pattern: string; // es. 'Observer'
  difficolta: 1 | 2 | 3;
  testo: string;
  codice?: { linguaggio: string; sorgente: string };
  // Tupla di 4 elementi: il compilatore TypeScript impedisce di averne di più o di meno.
  opzioni: [Opzione, Opzione, Opzione, Opzione];
  // Un solo campo (invece di un flag "corretta" per ogni opzione):
  // così non si può scrivere per errore due risposte corrette o nessuna.
  rispostaCorrettaId: IdOpzione;
  spiegazione: string;
}

// Versione da mandare ai client durante il round (senza soluzione né spiegazione).
// La soluzione esce solo con event:round_ended.
export type SfidaPubblica = Omit<Sfida, 'rispostaCorrettaId' | 'spiegazione'>;

export const ID_OPZIONI: readonly IdOpzione[] = ['A', 'B', 'C', 'D'];
export const TIPI_SFIDA: readonly TipoSfida[] = [
  'RICONOSCI_PATTERN',
  'TROVA_ERRORE',
  'RUOLO_CLASSE',
];

// Toglie soluzione e spiegazione: da usare prima di inviare la sfida ai client.
export function aSfidaPubblica(sfida: Sfida): SfidaPubblica {
  const { rispostaCorrettaId, spiegazione, ...pubblica } = sfida;
  return pubblica;
}
