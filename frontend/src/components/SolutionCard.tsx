import { answerList, joinIds } from '../state/answers';
import type { RoomState } from '../types/session';

/** Risposte giuste e spiegazione, a round chiuso. */
export function SolutionCard({ state }: { state: RoomState }) {
  const ids = answerList(state);
  if (ids.length === 0) return null;
  const options = state.options?.filter(({ id }) => ids.includes(id)) ?? [];
  return (
    <section className="solution" aria-labelledby="solution-title">
      <h2 id="solution-title" className="solution__title">
        {ids.length === 1 ? 'Risposta giusta' : 'Risposte giuste'}: {joinIds(ids)}
      </h2>
      {options.map(({ id, text }) => (
        <p key={id} className="solution__answer">{ids.length > 1 && `${id}. `}{text}</p>
      ))}
      <p>{state.explanation}</p>
    </section>
  );
}
