import { OPTION_IDS, ChallengeData, CHALLENGE_TYPES } from '../../../shared/challenge-data';

type Dato = Record<string, unknown>;

function èOggetto(v: unknown): v is Dato {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function testoValido(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

export function validateCatalog(dati: unknown): ChallengeData[] {
  const errori: string[] = [];

  if (!Array.isArray(dati)) {
    throw new Error('Catalogo sfide non valido: il file deve contenere un array di sfide.');
  }

  const idVisti = new Set<string>();

  dati.forEach((voce, indice) => {
    const nome = èOggetto(voce) && testoValido(voce.id) ? `Sfida "${voce.id}"` : `Sfida #${indice + 1}`;
    const errore = (msg: string) => errori.push(`${nome}: ${msg}`);

    if (!èOggetto(voce)) {
      errore('non è un oggetto.');
      return;
    }

    if (!testoValido(voce.id)) {
      errore('manca "id".');
    } else if (idVisti.has(voce.id)) {
      errore('id duplicato nel catalogo.');
    } else {
      idVisti.add(voce.id);
    }

    if (!Number.isInteger(voce.versione) || (voce.versione as number) < 1) {
      errore('"versione" deve essere un intero >= 1.');
    }
    if (!CHALLENGE_TYPES.includes(voce.tipo as never)) {
      errore(`"tipo" deve essere uno tra: ${CHALLENGE_TYPES.join(', ')}.`);
    }
    if (!testoValido(voce.pattern)) errore('manca "pattern".');
    if (![1, 2, 3].includes(voce.difficolta as number)) {
      errore('"difficolta" deve essere 1, 2 o 3.');
    }
    if (!testoValido(voce.testo)) errore('manca "testo".');
    if (!testoValido(voce.spiegazione)) errore('manca "spiegazione".');

    if (voce.codice !== undefined) {
      if (
        !èOggetto(voce.codice) ||
        !testoValido(voce.codice.linguaggio) ||
        !testoValido(voce.codice.sorgente)
      ) {
        errore('"codice" deve avere "linguaggio" e "sorgente" non vuoti.');
      }
    }
    if (voce.tipo === 'TROVA_ERRORE' || voce.tipo === 'RUOLO_CLASSE') {
      if (voce.codice === undefined) errore(`il tipo ${voce.tipo} richiede il campo "codice".`);
    }

    const opzioni = voce.opzioni;
    if (!Array.isArray(opzioni) || opzioni.length !== 4) {
      errore('"opzioni" deve contenere esattamente 4 elementi.');
    } else {
      const idOpzioni: unknown[] = [];
      const testi = new Set<string>();
      opzioni.forEach((o) => {
        if (!èOggetto(o)) {
          errore('un\'opzione non è un oggetto.');
          return;
        }
        idOpzioni.push(o.id);
        if (!testoValido(o.testo)) {
          errore(`l'opzione "${String(o.id)}" ha il testo vuoto.`);
        } else {
          const chiave = o.testo.trim().toLowerCase();
          if (testi.has(chiave)) errore(`testo di opzione duplicato: "${o.testo}".`);
          testi.add(chiave);
        }
      });
      const idOrdinati = [...idOpzioni].map(String).sort().join(',');
      if (idOrdinati !== OPTION_IDS.join(',')) {
        errore('gli id delle opzioni devono essere esattamente A, B, C, D (uno ciascuno).');
      }

      if (voce.answerMode === 'MULTIPLE') {
        const corrette = voce.risposteCorretteIds;
        if (voce.rispostaCorrettaId !== undefined) {
          errore('una sfida MULTIPLE non può avere "rispostaCorrettaId".');
        }
        if (!Array.isArray(corrette) || corrette.length < 2 || corrette.length > 3 ||
            new Set(corrette).size !== corrette.length || corrette.some((id) => !idOpzioni.includes(id))) {
          errore('"risposteCorretteIds" deve contenere 2 o 3 id di opzioni, senza ripetizioni.');
        }
      } else {
        if (voce.answerMode !== undefined && voce.answerMode !== 'SINGLE') {
          errore('"answerMode" deve essere SINGLE o MULTIPLE.');
        }
        if (voce.risposteCorretteIds !== undefined) {
          errore('"risposteCorretteIds" richiede "answerMode": "MULTIPLE".');
        }
        if (!idOpzioni.includes(voce.rispostaCorrettaId)) {
          errore('"rispostaCorrettaId" non corrisponde a nessuna opzione.');
        }
      }
    }
  });

  if (errori.length > 0) {
    throw new Error(`Catalogo sfide non valido:\n- ${errori.join('\n- ')}`);
  }

  return dati as ChallengeData[];
}
