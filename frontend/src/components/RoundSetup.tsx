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
  /** Da passare quando command:start_round accetterà le impostazioni. Senza, si vedono le regole fisse del server. */
  config?: SessionConfig;
  onChange?: (config: SessionConfig) => void;
}

/** Impostazioni del prossimo round. */
export function RoundSetup({ config, onChange }: Props) {
  if (!config || !onChange) {
    return (
      <section className="round-setup" aria-labelledby="round-setup-title">
        <h2 id="round-setup-title" className="round-setup__title">Prossimo round</h2>
        <dl className="round-setup__facts">
          <div><dt>Sfida</dt><dd>A caso dal catalogo</dd></div>
          <div><dt>Risposta giusta</dt><dd>100 punti</dd></div>
          <div><dt>Durata</dt><dd>30 secondi</dd></div>
        </dl>
        <p className="round-setup__note">Per ora queste impostazioni sono fisse.</p>
      </section>
    );
  }
  const change = (part: Partial<SessionConfig>) => onChange({ ...config, ...part });

  return (
    <section className="round-setup" aria-labelledby="round-setup-title">
      <h2 id="round-setup-title" className="round-setup__title">Prossimo round</h2>
      <fieldset className="round-setup__fields">
        <label className="round-setup__field">
          <span>Tipo di sfida</span>
          <select value={config.challengeType} onChange={e => change({ challengeType: e.target.value as ChallengeType })}>
            {Object.entries(challengeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="round-setup__field">
          <span>Regola di punteggio</span>
          <select value={config.scoringRule} onChange={e => change({ scoringRule: e.target.value as ScoringRule })}>
            {Object.entries(scoringLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="round-setup__check">
          <input type="checkbox" checked={config.streakBonus} onChange={e => change({ streakBonus: e.target.checked })} />
          <span>Bonus per risposte giuste di fila</span>
        </label>
      </fieldset>
    </section>
  );
}
