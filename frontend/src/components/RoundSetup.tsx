import type { ChallengeType, Question, RoundConfig, RoundRules, ScoringRule } from '../types/session';

export const challengeLabels: Record<ChallengeType, string> = {
  RICONOSCI_PATTERN: 'Riconosci il pattern',
  TROVA_ERRORE: "Trova l'errore",
  RUOLO_CLASSE: 'Ruolo della classe',
};

const scoringLabels: Record<ScoringRule, string> = {
  EXACT: 'Punteggio esatto',
  PARTIAL: 'Punteggio parziale',
  SPEED_BONUS: 'Bonus velocità',
};

const scoringEffects: Record<ScoringRule, string> = {
  EXACT: '100 punti alla risposta giusta. Se le risposte giuste sono più di una, servono tutte.',
  PARTIAL: 'Se le risposte giuste sono più di una, i punti sono in proporzione: ogni scelta sbagliata ne annulla una giusta. Nelle altre domande vale come il punteggio esatto.',
  SPEED_BONUS: '100 punti alla risposta giusta, più 1 per ogni secondo rimasto.',
};

/** Regole del round in una riga, per chi sta giocando. */
export function rulesSummary({ scoringRule, streakBonus, firstCorrectBonus, answerMode }: Partial<RoundRules & Pick<Question, 'answerMode'>>) {
  if (!scoringRule) return '';
  return [
    scoringRule === 'SPEED_BONUS' ? '100 punti più 1 per ogni secondo rimasto'
      : scoringRule === 'PARTIAL' && answerMode === 'MULTIPLE' ? 'fino a 100 punti, ogni scelta sbagliata ne annulla una giusta'
        : '100 punti',
    firstCorrectBonus && '+30 alla prima risposta giusta',
    streakBonus && '+50 dalla terza giusta di fila',
  ].filter(Boolean).join(', ');
}

interface Props {
  config: RoundConfig;
  onChange: (config: RoundConfig) => void;
}

/** Impostazioni del prossimo round, inviate con command:start_round. */
export function RoundSetup({ config, onChange }: Props) {
  const change = (part: Partial<RoundConfig>) => onChange({ ...config, ...part });

  return (
    <section className="round-setup" aria-labelledby="round-setup-title">
      <h2 id="round-setup-title" className="round-setup__title">Prossimo round</h2>
      <fieldset className="round-setup__fields">
        <legend className="visually-hidden">Impostazioni del prossimo round</legend>
        <label className="round-setup__field">
          <span>Tipo di sfida</span>
          <select value={config.challengeType ?? ''}
            onChange={e => change({ challengeType: (e.target.value || undefined) as ChallengeType | undefined })}>
            <option value="">A caso dal catalogo</option>
            {Object.entries(challengeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="round-setup__field">
          <span>Regola di punteggio</span>
          <select value={config.scoringRule} aria-describedby="scoring-effect"
            onChange={e => change({ scoringRule: e.target.value as ScoringRule })}>
            {Object.entries(scoringLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <p id="scoring-effect" className="round-setup__note">{scoringEffects[config.scoringRule]}</p>
        <label className="round-setup__check">
          <input type="checkbox" checked={config.firstCorrectBonus}
            onChange={e => change({ firstCorrectBonus: e.target.checked })} />
          <span>+30 alla prima squadra che risponde giusto</span>
        </label>
        <label className="round-setup__check">
          <input type="checkbox" checked={config.streakBonus} onChange={e => change({ streakBonus: e.target.checked })} />
          <span>+50 dalla terza risposta giusta di fila</span>
        </label>
      </fieldset>
      <p className="round-setup__note">Il round dura 30 secondi, 45 se le risposte giuste sono più di una, e poi si chiude da solo.</p>
    </section>
  );
}
