import { useState } from 'react';

interface Props {
  code: string;
}

/** Codice della partita, grande per il proiettore, con copia negli appunti. */
export function RoomCode({ code }: Props) {
  const [copia, setCopia] = useState<'pronto' | 'copiato' | 'errore'>('pronto');
  const gruppi = code.match(/.{1,4}/g) ?? [code];

  async function copiaCodice() {
    try {
      await navigator.clipboard.writeText(code);
      setCopia('copiato');
    } catch {
      setCopia('errore');
    }
  }

  return (
    <div className="room-code court">
      <p className="room-code__label" id="room-code-label">Codice della partita</p>
      <p className="room-code__value" aria-labelledby="room-code-label">
        {gruppi.map((gruppo, i) => (
          <span key={i}>{gruppo}</span>
        ))}
      </p>
      <p className="room-code__hint">Le squadre lo inseriscono per entrare.</p>
      <button type="button" className="room-code__copy" onClick={copiaCodice}>
        {copia === 'copiato' ? 'Codice copiato' : 'Copia il codice'}
      </button>
      <span className="visually-hidden" role="status">
        {copia === 'copiato' ? 'Codice copiato negli appunti' : copia === 'errore' ? 'Copia non riuscita: dettalo a voce' : ''}
      </span>
    </div>
  );
}
