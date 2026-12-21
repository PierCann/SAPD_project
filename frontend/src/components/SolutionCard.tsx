import type { RoomState } from '../types/session';

/** Risposta giusta e spiegazione, a round chiuso. */
export function SolutionCard({ state }: { state: RoomState }) {
  if (!state.answerId) return null;
  const option = state.options?.find(({ id }) => id === state.answerId);
  return (
    <section className="solution" aria-labelledby="solution-title">
      <h2 id="solution-title" className="solution__title">Risposta giusta: {state.answerId}</h2>
      {option && <p className="solution__answer">{option.text}</p>}
      <p>{state.explanation}</p>
    </section>
  );
}
