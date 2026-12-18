import { useEffect, useState } from 'react';
import { getHealth } from '../api/health';

type Stato = 'verifica' | 'ok' | 'database-giu' | 'irraggiungibile';

const messaggi: Record<Stato, string> = {
  verifica: 'Verifica del server in corso…',
  ok: 'Server e database raggiungibili',
  'database-giu': 'Server raggiungibile, database non raggiungibile',
  irraggiungibile: 'Server non raggiungibile',
};

export function BackendStatus() {
  const [stato, setStato] = useState<Stato>('verifica');

  useEffect(() => {
    const controller = new AbortController();
    getHealth(controller.signal)
      .then(health => setStato(health.database === 'up' ? 'ok' : 'database-giu'))
      .catch(error => {
        if (!controller.signal.aborted) {
          console.error(error);
          setStato('irraggiungibile');
        }
      });
    return () => controller.abort();
  }, []);

  return (
    <p className={`backend-status backend-status--${stato}`} role="status">
      {messaggi[stato]}
    </p>
  );
}
