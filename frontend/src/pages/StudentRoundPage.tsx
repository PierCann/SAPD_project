import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { AppBar } from '../components/AppBar';
import { CountdownTimer } from '../components/CountdownTimer';
import { Leaderboard } from '../components/Leaderboard';
import { placeOf } from '../components/Podium';
import { QuestionView } from '../components/QuestionView';
import { SolutionCard } from '../components/SolutionCard';
import { newId } from '../newId';
import { useRoom, type AccessProblem } from '../socket/useRoom';
import { clearTeam, loadAnswer, loadTeam, saveAnswer, type JoinedTeam } from '../state/studentStorage';
import { useTimeLeft } from '../state/useTimeLeft';
import type { RoomState } from '../types/session';

export function StudentRoundPage() {
  const navigate = useNavigate();
  const [team] = useState(loadTeam);
  if (!team) return <Navigate to="/" replace />;

  function leave(problem?: AccessProblem) {
    clearTeam();
    navigate('/', {
      replace: true,
      state: problem && {
        notice: problem === 'expired'
          ? "L'accesso della squadra è scaduto. Chiedi al docente come continuare."
          : 'La partita non è più disponibile. Chiedi un nuovo codice al docente.',
      },
    });
  }
  return <Game team={team} onLeave={leave} />;
}

function Game({ team, onLeave }: { team: JoinedTeam; onLeave: (problem?: AccessProblem) => void }) {
  const { state, connection, send } = useRoom(team.token, team.sessionId, onLeave);

  // Nuova domanda o esito: si riparte dall'alto, anche se si era scesi fino alle risposte.
  useEffect(() => { window.scrollTo(0, 0); }, [state?.phase, state?.currentRoundNumber]);

  function leave() {
    if (state?.phase === 'SESSION_FINISHED' ||
        window.confirm('Vuoi uscire? La squadra non potrà rientrare in questa partita.')) onLeave();
  }

  return (
    <>
    <AppBar context={<p className="bar__team">{team.teamName}</p>}>
      <button type="button" onClick={leave}>Esci</button>
    </AppBar>
    <main className={`student${state?.phase === 'LOBBY' ? ' student--waiting court' : ''}`}>
      {connection === 'offline' && (
        <p className="student__offline" role="status">Collegamento perso, nuovo tentativo in corso…</p>
      )}
      {!state ? <p>Collegamento alla partita…</p>
        : state.phase === 'LOBBY' ? (
          <div className="student__wait">
            <h1>Siete dentro</h1>
            <p>La prima domanda compare qui quando il docente avvia il round.</p>
          </div>
        )
        : state.phase === 'ACTIVE'
          ? <ActiveRound key={state.currentRoundNumber} state={state} online={connection === 'online'} send={send} />
          : <RoundResult state={state} teamId={team.teamId} />}
    </main>
    </>
  );
}

const submitErrors: Record<string, string> = {
  OFFLINE: 'Sei scollegato. Aspetta un momento e invia di nuovo.',
  NO_REPLY: 'Il server non ha confermato. Invia di nuovo: la risposta conta una volta sola.',
  ROUND_EXPIRED: 'Il tempo è scaduto: la risposta non è stata accettata.',
  WRONG_ROUND: 'Questo round è già chiuso.',
  INVALID_TRANSITION: 'Questo round è già chiuso.',
};

interface ActiveRoundProps {
  state: RoomState;
  online: boolean;
  send: ReturnType<typeof useRoom>['send'];
}

function ActiveRound({ state, online, send }: ActiveRoundProps) {
  const { sessionId, currentRoundNumber: roundNumber, options = [] } = state;
  const msLeft = useTimeLeft(state.expiresAt);
  const [choice, setChoice] = useState(() => loadAnswer(sessionId, roundNumber));
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const attempt = useRef({ answerId: '', commandId: '' });
  const formRef = useRef<HTMLFormElement>(null);

  const answered = sent || state.answered === true;
  const locked = answered || sending || msLeft === 0;

  // Tasti 1-4 o A-D per scegliere, Invio per confermare (NFR-19).
  useEffect(() => {
    if (locked) return;
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const option = options.find(({ id }, i) => event.key === String(i + 1) || event.key.toUpperCase() === id);
      if (!option) return;
      setChoice(option.id);
      formRef.current?.querySelector<HTMLInputElement>(`input[value="${option.id}"]`)?.focus();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [locked, options]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked || !choice || !online) return;
    if (attempt.current.answerId !== choice) attempt.current = { answerId: choice, commandId: newId() };
    setSending(true);
    setError('');
    const problem = await send('command:submit_answer', { roundNumber, answerId: choice }, attempt.current.commandId);
    if (!problem) {
      saveAnswer(sessionId, roundNumber, choice);
      setSent(true);
    } else if (problem === 'ALREADY_ANSWERED') {
      // Vale una risposta precedente: non sappiamo quale, quindi non la indichiamo.
      setChoice(null);
      setSent(true);
    } else {
      setError(submitErrors[problem] ?? 'La risposta non è stata inviata. Riprova.');
    }
    setSending(false);
  }

  return (
    <>
      <div className="student__round">
        <h1>Round {roundNumber}</h1>
        <CountdownTimer msLeft={msLeft} />
      </div>
      <QuestionView state={state}>
        <form ref={formRef} className="question__answers" onSubmit={submit}>
          <fieldset className="choices" disabled={locked}>
            <legend className="visually-hidden">Scegli una risposta</legend>
            {options.map(option => (
              <label key={option.id} className="choice">
                <input type="radio" name="answer" value={option.id} checked={choice === option.id}
                  onChange={() => setChoice(option.id)} />
                <span className="choice__key">{option.id}</span>
                <span>{option.text}</span>
              </label>
            ))}
          </fieldset>
          <div className="student__send">
            {!answered && msLeft > 0 && (
              <button type="submit" className="ts-button" aria-disabled={locked || !choice || !online}>
                {sending ? 'Invio in corso…' : 'Invia la risposta'}
              </button>
            )}
            <p role="status">
              {answered ? 'Risposta inviata. Aspetta che il docente chiuda il round.'
                : msLeft === 0 ? 'Tempo scaduto: non avete risposto. Aspetta che il docente chiuda il round.'
                  : ''}
            </p>
            <p className="lobby__error" role="alert">{error}</p>
          </div>
        </form>
      </QuestionView>
    </>
  );
}

function RoundResult({ state, teamId }: { state: RoomState; teamId: string }) {
  const leaderboard = state.leaderboard ?? [];
  const own = leaderboard.find(entry => entry.teamId === teamId);
  const answer = loadAnswer(state.sessionId, state.currentRoundNumber);
  const finished = state.phase === 'SESSION_FINISHED';
  // I punti dell'ultimo round vengono dal server; la risposta ricordata serve solo a dire quale era.
  const outcome = own && own.lastRoundDelta > 0 ? 'right' : answer ? 'wrong' : 'none';
  const position = own ? placeOf(leaderboard, own.score) : null;

  return (
    <>
      <div className={`outcome outcome--${outcome}`} role="status">
        <span className="outcome__icon" aria-hidden="true">{outcome === 'right' ? '✓' : outcome === 'wrong' ? '✕' : '–'}</span>
        <div>
          <h1>{outcome === 'right' ? `Risposta giusta, +${own!.lastRoundDelta} punti`
            : outcome === 'wrong' ? `Risposta sbagliata: avevate scelto ${answer}` : 'Nessun punto in questo round'}</h1>
          {finished && position && <p>Partita conclusa: siete arrivati al {position}º posto.</p>}
          {!finished && <p>Il prossimo round parte quando lo avvia il docente.</p>}
        </div>
      </div>
      <SolutionCard state={state} />
      <Leaderboard entries={leaderboard} ownTeamId={teamId}
        title={finished ? 'Classifica finale' : `Classifica dopo il round ${state.currentRoundNumber}`} />
    </>
  );
}
