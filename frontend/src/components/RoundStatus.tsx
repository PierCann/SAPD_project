import { useTimeLeft } from '../state/useTimeLeft';
import type { RoomState } from '../types/session';
import { CountdownTimer } from './CountdownTimer';

/** Round in corso visto dal docente: tempo e risposte arrivate. */
export function RoundStatus({ state }: { state: RoomState }) {
  const msLeft = useTimeLeft(state.expiresAt);
  return (
    <section className="round-status" aria-labelledby="round-status-title">
      <h2 id="round-status-title" className="round-setup__title">Round {state.currentRoundNumber}</h2>
      <CountdownTimer msLeft={msLeft} />
      {state.progress && (
        <p className="round-status__answers">
          <strong>{state.progress.received} su {state.progress.total}</strong> squadre hanno risposto
        </p>
      )}
    </section>
  );
}
