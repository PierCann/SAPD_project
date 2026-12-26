import type { ReactNode } from 'react';
import { useTimeLeft } from '../state/useTimeLeft';
import type { RoomState } from '../types/session';
import { CountdownTimer } from './CountdownTimer';

/** Round in corso per il docente: numero, tempo, risposte arrivate e comandi. */
export function RoundStatus({ state, children }: { state: RoomState; children?: ReactNode }) {
  const msLeft = useTimeLeft(state.expiresAt);
  return (
    <section className="round-status" aria-labelledby="round-status-title">
      <h1 id="round-status-title" className="round-status__title">Round {state.currentRoundNumber}</h1>
      <CountdownTimer msLeft={msLeft} answerMode={state.answerMode} />
      {state.progress && (
        <p className="round-status__answers">
          <strong>{state.progress.received} su {state.progress.total}</strong> hanno risposto
        </p>
      )}
      {children && <div className="round-status__actions">{children}</div>}
    </section>
  );
}
