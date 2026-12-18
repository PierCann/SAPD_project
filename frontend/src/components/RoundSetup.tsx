import type { ChallengeType, ScoringRule, SessionConfig } from '../types/session';

// Nomi delle classi da docs/ARCHITECTURE.md §7 (Factory Method e Strategy + Decorator).
export const challengeLabels: Record<ChallengeType, { nome: string; effetto: string }> = {
  RECOGNIZE_PATTERN: { nome: 'Riconosci il pattern', effetto: 'Le squadre leggono un frammento di codice e scelgono quale pattern GoF usa.' },
  FIND_BUG: { nome: "Trova l'errore", effetto: "Le squadre individuano dove l'implementazione del pattern è sbagliata." },
  CLASS_ROLE: { nome: 'Ruolo della classe', effetto: 'Le squadre indicano che ruolo ha una classe dentro il pattern.' },
};

export const scoringLabels: Record<ScoringRule, { nome: string; effetto: string }> = {
  EXACT: { nome: 'Punteggio esatto', effetto: 'Punti solo alla risposta giusta.' },
  PARTIAL: { nome: 'Punteggio parziale', effetto: 'Punti anche alle risposte vicine a quella giusta.' },
  SPEED_BONUS: { nome: 'Bonus velocità', effetto: 'Più punti a chi risponde giusto prima.' },
};

interface Props {
  config: SessionConfig;
  disabled: boolean;
  onChange: (config: SessionConfig) => void;
}

/** Impostazioni del primo round; l'effetto di ogni scelta è scritto sotto. */
export function RoundSetup({ config, disabled, onChange }: Props) {
  const sfida = challengeLabels[config.challengeType];
  const punteggio = scoringLabels[config.scoringRule];

  return (
    <section className="round-setup" aria-labelledby="round-setup-title">
      <h2 id="round-setup-title" className="round-setup__title">Primo round</h2>
      <fieldset className="round-setup__fields" disabled={disabled}>
        <label className="round-setup__field">
          <span>Tipo di sfida</span>
          <select
            value={config.challengeType}
            onChange={e => onChange({ ...config, challengeType: e.target.value as ChallengeType })}
          >
            {Object.entries(challengeLabels).map(([valore, { nome }]) => (
              <option key={valore} value={valore}>{nome}</option>
            ))}
          </select>
        </label>
        <label className="round-setup__field">
          <span>Regola di punteggio</span>
          <select
            value={config.scoringRule}
            onChange={e => onChange({ ...config, scoringRule: e.target.value as ScoringRule })}
          >
            {Object.entries(scoringLabels).map(([valore, { nome }]) => (
              <option key={valore} value={valore}>{nome}</option>
            ))}
          </select>
        </label>
        <label className="round-setup__check">
          <input
            type="checkbox"
            checked={config.streakBonus}
            onChange={e => onChange({ ...config, streakBonus: e.target.checked })}
          />
          <span>Bonus per risposte giuste di fila</span>
        </label>
      </fieldset>
      <div className="round-setup__effect">
        <p><strong>{sfida.nome}.</strong> {sfida.effetto}</p>
        <p>
          <strong>{punteggio.nome}.</strong> {punteggio.effetto}
          {config.streakBonus ? ' In più, punti extra a ogni risposta giusta consecutiva.' : ''}
        </p>
      </div>
    </section>
  );
}
