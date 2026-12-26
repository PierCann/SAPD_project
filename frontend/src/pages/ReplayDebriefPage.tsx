import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { ApiError } from '../api/http';
import { getReplay } from '../api/sessions';
import { AppBar } from '../components/AppBar';
import { Leaderboard } from '../components/Leaderboard';
import { ReplayControls } from '../components/ReplayControls';
import { joinIds } from '../state/answers';
import { ReplayIterator, outcomeLabels, type AnswerOutcome } from '../state/ReplayIterator';
import { clearToken, loadRoom, loadToken } from '../state/teacherStorage';
import type { ReplayData } from '../types/session';

const STEP_MS = 1200;
const outcomeMarks: Record<AnswerOutcome, string> = { right: '✓', partial: '~', wrong: '✕' };

/** Rivede la partita aperta in questa scheda: il server non ha un elenco delle partite passate. */
export function ReplayDebriefPage() {
  const navigate = useNavigate();
  const [token] = useState(loadToken);
  const [room] = useState(loadRoom);
  const [data, setData] = useState<ReplayData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token || !room) return;
    let active = true;
    setFailed(false);
    getReplay(token, room.sessionId)
      .then(replay => active && setData(replay))
      .catch(error => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) {
          clearToken();
          navigate('/docente/accesso', { replace: true, state: { expired: true } });
        } else if (error instanceof ApiError && [403, 404].includes(error.status)) {
          navigate('/docente/lobby', { replace: true }); // La lobby spiega che la partita non c'è più.
        } else setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [token, room, navigate, attempt]);

  if (!token || !room) return <Navigate to="/docente/lobby" replace />;
  return (
    <>
    <AppBar><Link to="/docente/lobby">Torna alla partita</Link></AppBar>
    <main className="board">
      <h1>Replay della partita</h1>
      {failed ? (
        <p role="alert">Il replay non è stato caricato.{' '}
          <button type="button" className="lobby__secondary" onClick={() => setAttempt(n => n + 1)}>Riprova</button>
        </p>
      ) : !data ? <p>Caricamento del replay…</p>
        : data.statistics.rounds.length === 0 ? <p>Il replay è disponibile dopo l'avvio del primo round.</p>
          : <Player data={data} />}
    </main>
    </>
  );
}

function Player({ data }: { data: ReplayData }) {
  const iterator = useMemo(() => new ReplayIterator(data.events), [data]);
  const rounds = useMemo(() => data.events
    .filter(event => event.type === 'RoundStarted')
    .map(event => ({ roundNumber: event.payload.roundNumber!, position: event.sequenceNumber })), [data]);
  const [frame, setFrame] = useState(() => iterator.seek(rounds[0].position));
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setFrame(iterator.next());
      if (!iterator.hasNext()) setPlaying(false);
    }, STEP_MS);
    return () => clearInterval(timer);
  }, [playing, iterator]);

  function move(step: () => ReturnType<ReplayIterator['seek']>) {
    setPlaying(false);
    setFrame(step());
  }

  const { teamCount } = data.statistics;
  return (
    <>
      <section className="replay__stage court" aria-label="Lettore">
      <p className="replay__event" aria-live={playing ? 'off' : 'polite'}>{frame.description}</p>
      <ReplayControls position={frame.position} length={iterator.length} playing={playing} rounds={rounds}
        currentRound={frame.roundNumber}
        onSeek={position => move(() => iterator.seek(position))}
        onPrevious={() => move(() => iterator.previous())}
        onNext={() => move(() => iterator.next())}
        onTogglePlay={() => {
          if (!playing && !iterator.hasNext()) setFrame(iterator.seek(0));
          setPlaying(!playing);
        }} />
      </section>
      <div className="lobby__columns replay__panels">
        <section aria-labelledby="replay-answers">
          <h2 id="replay-answers" className="round-setup__title">
            {frame.roundNumber ? `Risposte del round ${frame.roundNumber}` : 'Risposte'}
          </h2>
          {frame.answers.length === 0 ? <p>Nessuna risposta fino a questo punto.</p> : (
            <ul className="replay__answers">
              {frame.answers.map(answer => (
                <li key={answer.teamId}>
                  <span>{answer.teamName}</span>
                  <span className={`replay__${answer.outcome}`}>
                    {joinIds(answer.answerIds)} <span aria-hidden="true">{outcomeMarks[answer.outcome]}</span>{' '}
                    {outcomeLabels[answer.outcome]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <Leaderboard entries={frame.leaderboard} title="Classifica in questo momento" />
      </div>
      <table className="leaderboard replay__stats">
        <caption>Risultati di tutta la partita</caption>
        <thead><tr><th scope="col">Round</th><th scope="col">Hanno risposto</th><th scope="col">Risposte giuste</th><th scope="col">In parte giuste</th></tr></thead>
        <tbody>
          {data.statistics.rounds.map(({ roundNumber, submitted, correct, partial }) => (
            <tr key={roundNumber}><th scope="row">{roundNumber}</th><td>{submitted} su {teamCount}</td><td>{correct} su {submitted}</td><td>{partial} su {submitted}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
