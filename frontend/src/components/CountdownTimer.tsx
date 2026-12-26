import { ROUND_MS, type AnswerMode } from '../types/session';

/** Barra e secondi rimasti. La scadenza che conta è quella del server. */
export function CountdownTimer({ msLeft, answerMode = 'SINGLE' }: { msLeft: number; answerMode?: AnswerMode }) {
  const seconds = Math.ceil(msLeft / 1000);
  return (
    <div className={`countdown${seconds <= 5 ? ' countdown--ending' : ''}`}>
      <p className="countdown__text" role="timer">{seconds === 0 ? 'Tempo scaduto' : `${seconds} s`}</p>
      <div className="countdown__track" aria-hidden="true">
        <div className="countdown__bar" style={{ transform: `scaleX(${Math.min(1, msLeft / ROUND_MS[answerMode])})` }} />
      </div>
    </div>
  );
}
