import type { ChallengeType, ScoringRule, SessionConfig } from '../types/session';

export const challengeLabels: Record<ChallengeType, string> = {
  RICONOSCI_PATTERN: 'Riconosci il pattern',
  TROVA_ERRORE: "Trova l'errore",
  RUOLO_CLASSE: 'Ruolo della classe',
};

export const scoringLabels: Record<ScoringRule, string> = {
  EXACT: 'Punteggio esatto',
  PARTIAL: 'Punteggio parziale',
  SPEED_BONUS: 'Bonus velocità',
};

interface Props {
  /** Da passare quando command:start_round accetterà le impostazioni. Senza, i controlli restano bloccati. */
  config?: SessionConfig;
  onChange?: (config: SessionConfig) => void;
}

/** Impostazioni del prossimo round. */
export function RoundSetup({ config, onChange }: Props) {
  const enabled = config !== undefined && onChange !== undefined;
  const change = (part: Partial<SessionConfig>) => enabled && onChange({ ...config, ...part });

  return (
    <section className="round-setup" aria-labelledby="round-setup-title">
      <h2 id="round-setup-title" className="round-setup__title">Prossimo round</h2>
      <fieldset className="round-setup__fields" disabled={!enabled} aria-describedby={enabled ? undefined : 'round-setup-note'}>
        <label className="round-setup__field">
          <span>Tipo di sfida</span>
          <select value={config?.challengeType ?? ''} onChange={e => change({ challengeType: e.target.value as ChallengeType })}>
            {!enabled && <option value="">A caso dal catalogo</option>}
            {Object.entries(challengeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="round-setup__field">
          <span>Regola di punteggio</span>
          <select value={config?.scoringRule ?? 'EXACT'} onChange={e => change({ scoringRule: e.target.value as ScoringRule })}>
            {Object.entries(scoringLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="round-setup__check">
          <input type="checkbox" checked={config?.streakBonus ?? false} onChange={e => change({ streakBonus: e.target.checked })} />
          <span>Bonus per risposte giuste di fila</span>
        </label>
      </fieldset>
      {!enabled && (
        <p id="round-setup-note" className="round-setup__effect">
          Per ora queste scelte sono bloccate. Il server prende una domanda a caso dal catalogo e dà 100 punti alla
          risposta giusta.
        </p>
      )}
    </section>
  );
}
