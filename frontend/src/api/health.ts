// Chiamata REST di prova: verifica che backend e database rispondano.
// Il percorso è relativo: in sviluppo lo inoltra Vite, in Docker lo inoltra nginx.

export interface HealthStatus {
  status: 'ok' | 'error';
  database: 'up' | 'down';
}

export async function getHealth(signal?: AbortSignal): Promise<HealthStatus> {
  const response = await fetch('/api/health', { signal });
  if (!response.ok && response.status !== 503) {
    throw new Error(`Risposta inattesa dal backend: ${response.status}`);
  }
  return (await response.json()) as HealthStatus;
}
