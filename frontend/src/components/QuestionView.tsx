import type { ReactNode } from 'react';
import type { RoomState } from '../types/session';
import { CodeViewer } from './CodeViewer';
import { challengeLabels, rulesSummary } from './RoundSetup';

/** Domanda e codice; le opzioni arrivano come figli perché cambiano tra docente e studente. */
export function QuestionView({ state, children }: { state: RoomState; children: ReactNode }) {
  const rules = rulesSummary(state);
  return (
    <section className="question" aria-labelledby="question-title">
      <div className="question__head">
        {state.challengeType && <p className="question__type">{challengeLabels[state.challengeType]}{rules && `: ${rules}`}</p>}
        <h2 id="question-title" className="question__title">{state.question}</h2>
        {state.answerMode === 'MULTIPLE' && <p className="question__hint">Scegli tutte le risposte giuste.</p>}
      </div>
      <div className="question__body">
        {state.snippet && <CodeViewer code={state.snippet} />}
        {children}
      </div>
    </section>
  );
}
