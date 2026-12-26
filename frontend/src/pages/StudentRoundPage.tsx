import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { AppBar } from '../components/AppBar';
import { CountdownTimer } from '../components/CountdownTimer';
import { Leaderboard } from '../components/Leaderboard';
import { placeOf } from '../components/Podium';
import { QuestionView } from '../components/QuestionView';
import { SolutionCard } from '../components/SolutionCard';
import { newId } from '../newId';
import { answerList, joinIds } from '../state/answers';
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
  const multiple = state.answerMode === 'MULTIPLE';
  const [choices, setChoices] = useState(() => loadAnswer(sessionId, roundNumber));
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const attempt = useRef({ answer: '', commandId: '' });
  const formRef = useRef<HTMLFormElement>(null);

  const answered = sent || state.answered === true;
  const locked = answered || sending || msLeft === 0;

  const choose = useCallback((id: string) => setChoices(current => !multiple ? [id]
    : current.includes(id) ? current.filter(other => other !== id) : [...current, id].sort()), [multiple]);

  // Tasti 1-4 o A-D per scegliere, Invio per confermare (NFR-19).
  useEffect(() => {
    if (locked) return;
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const option = options.find(({ id }, i) => event.key === String(i + 1) || event.key.toUpperCase() === id);
      if (!option) return;
      choose(option.id);
      formRef.current?.querySelector<HTMLInputElement>(`input[value="${option.id}"]`)?.focus();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [locked, options, choose]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked || choices.length === 0 || !online) return;
    const answer = choices.join();
    if (attempt.current.answer !== answer) attempt.current = { answer, commandId: newId() };
    setSending(true);
    setError('');
    const problem = await send('command:submit_answer', {
      roundNumber, ...(multiple ? { answerIds: choices } : { answerId: choices[0] }),
    }, attempt.current.commandId);
    if (!problem) {
      saveAnswer(sessionId, roundNumber, choices);
      setSent(true);
    } else if (problem === 'ALREADY_ANSWERED') {
      // Vale una risposta precedente: non sappiamo quale, quindi non la indichiamo.
      setChoices([]);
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
        <CountdownTimer msLeft={msLeft} answerMode={state.answerMode} />
      </div>
      <QuestionView state={state}>
        <form ref={formRef} className="question__answers" onSubmit={submit}>
          <fieldset className="choices" disabled={locked}>
            <legend className="visually-hidden">{multiple ? 'Scegli tutte le risposte giuste' : 'Scegli una risposta'}</legend>
            {options.map(option => (
              <label key={option.id} className="choice">
                <input type={multiple ? 'checkbox' : 'radio'} name="answer" value={option.id}
                  checked={choices.includes(option.id)} onChange={() => choose(option.id)} />
                <span className="choice__key">{option.id}</span>
                <span>{option.text}</span>
              </label>
            ))}
          </fieldset>
          <div className="student__send">
            {!answered && msLeft > 0 && (
              <button type="submit" className="ts-button" aria-disabled={locked || choices.length === 0 || !online}>
                {sending ? 'Invio in corso…' : multiple ? 'Invia le risposte' : 'Invia la risposta'}
              </button>
            )}
            <p role="status">
              {answered ? "Risposta inviata. L'esito arriva alla fine del round."
                : msLeft === 0 ? "Tempo scaduto: non avete risposto. Sta arrivando l'esito."
                  : ''}
            </p>
            <p className="lobby__error" role="alert">{error}</p>
          </div>
        </form>
      </QuestionView>
    </>
  );
}

const outcomeIcons = { right: '✓', partial: '~', wrong: '✕', none: '–' };

function RoundResult({ state, teamId }: { state: RoomState; teamId: string }) {
  const leaderboard = state.leaderboard ?? [];
  const own = leaderboard.find(entry => entry.teamId === teamId);
  const answer = loadAnswer(state.sessionId, state.currentRoundNumber);
  const finished = state.phase === 'SESSION_FINISHED';
  // I punti dell'ultimo round vengono dal server; la risposta ricordata serve solo a dire quale era.
  // Una risposta completa vale almeno 100 punti con ogni regola, una in parte giusta sempre meno.
  const points = own?.lastRoundDelta ?? 0;
  const outcome = points >= 100 ? 'right' : points > 0 ? 'partial' : answer.length > 0 ? 'wrong' : 'none';
  const wrong = answerList(state).length > 1 ? 'Risposta non esatta' : 'Risposta sbagliata';
  const position = own ? placeOf(leaderboard, own.score) : null;

  return (
    <>
      <div className={`outcome outcome--${outcome}`} role="status">
        <span className="outcome__icon" aria-hidden="true">{outcomeIcons[outcome]}</span>
        <div>
          <h1>{outcome === 'right' ? `Risposta giusta, +${points} punti`
            : outcome === 'partial' ? `Risposta in parte giusta, +${points} punti`
            : outcome === 'wrong' ? `${wrong}: avevate scelto ${joinIds(answer)}` : 'Nessun punto in questo round'}</h1>
          {outcome === 'partial' && answer.length > 0 && <p>Avevate scelto {joinIds(answer)}.</p>}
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
