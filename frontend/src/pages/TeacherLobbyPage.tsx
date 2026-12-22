import { useState } from 'react';
import { useNavigate, Link, Navigate } from 'react-router';
import { ApiError } from '../api/http';
import { createRoom } from '../api/sessions';
import { AppBar } from '../components/AppBar';
import { Leaderboard } from '../components/Leaderboard';
import { Podium } from '../components/Podium';
import { QuestionView } from '../components/QuestionView';
import { RoomCode } from '../components/RoomCode';
import { RoundSetup } from '../components/RoundSetup';
import { RoundStatus } from '../components/RoundStatus';
import { SolutionCard } from '../components/SolutionCard';
import { TeamList } from '../components/TeamList';
import { useRoom, type AccessProblem } from '../socket/useRoom';
import { clearRoom, clearToken, loadRoom, loadToken, saveRoom } from '../state/teacherStorage';
import type { Room, RoundConfig, SessionPhase } from '../types/session';
import './TeacherLobbyPage.css';

/** Sceglie cosa mostrare: accesso, creazione della partita oppure lobby. */
export function TeacherLobbyPage() {
  const navigate = useNavigate();
  const [token] = useState(loadToken);
  const [room, setRoom] = useState(loadRoom);
  const [notice, setNotice] = useState('');

  if (!token) return <Navigate to="/docente/accesso" replace />;

  function leave(expired: boolean) {
    clearToken();
    if (!expired) clearRoom(); // Dopo una scadenza il docente ritrova la sua partita.
    navigate('/docente/accesso', { replace: true, state: { expired } });
  }

  function forgetRoom(message = '') {
    clearRoom();
    setRoom(null);
    setNotice(message);
  }

  if (!room) {
    return (
      <NewRoom
        token={token}
        notice={notice}
        onCreated={created => {
          saveRoom(created);
          setNotice('');
          setRoom(created);
        }}
        onLeave={leave}
      />
    );
  }
  return (
    <Lobby
      key={room.sessionId}
      token={token}
      room={room}
      onNewRoom={() => forgetRoom()}
      onLeave={leave}
      onAccessProblem={problem => problem === 'expired'
        ? leave(true)
        : forgetRoom('La partita di prima non è più disponibile. Creane una nuova.')}
    />
  );
}

interface NewRoomProps {
  token: string;
  notice: string;
  onCreated: (room: Room) => void;
  onLeave: (expired: boolean) => void;
}

function NewRoom({ token, notice, onCreated, onLeave }: NewRoomProps) {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  async function create() {
    if (creating) return;
    setCreating(true);
    setError('');
    try {
      onCreated(await createRoom(token));
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) return onLeave(true);
      setError('La partita non è stata creata. Controlla che il server sia acceso e riprova.');
      setCreating(false);
    }
  }

  return (
    <main className="login court">
      <div className="login__intro-block">
        <h1 className="login__title">Nuova partita</h1>
        <p className="login__intro">Ottieni un codice da proiettare: le squadre lo useranno per entrare.</p>
      </div>
      <div className="login__panel">
      {(error || notice) && <p className={error ? 'lobby__error' : 'new-room__notice'} role="alert">{error || notice}</p>}
      <div className="new-room__actions">
        <button type="button" className="ts-button" aria-disabled={creating} onClick={create}>
          {creating ? 'Creazione in corso…' : 'Crea la partita'}
        </button>
        <button type="button" className="lobby__secondary" onClick={() => onLeave(false)}>Esci</button>
      </div>
      </div>
    </main>
  );
}

const phaseLabels: Record<SessionPhase, string> = {
  LOBBY: 'In attesa delle squadre',
  ACTIVE: 'Round in corso',
  ROUND_ENDED: 'Round chiuso',
  SESSION_FINISHED: 'Partita conclusa',
};

const commandErrors: Record<string, string> = {
  OFFLINE: 'Il server non è collegato. Aspetta che torni e riprova.',
  NO_REPLY: 'Il server non ha risposto. Controlla lo stato della partita prima di riprovare.',
  INVALID_TRANSITION: 'La partita ha già cambiato fase. Controlla lo stato e riprova.',
  WRONG_ROUND: 'Il round è già cambiato. Controlla lo stato e riprova.',
};

interface LobbyProps {
  token: string;
  room: Room;
  onNewRoom: () => void;
  onLeave: (expired: boolean) => void;
  onAccessProblem: (problem: AccessProblem) => void;
}

// Ogni fase ha una sola decisione: avviare, chiudere o rivedere. I comandi restano sempre in vista.
function Lobby({ token, room, onNewRoom, onLeave, onAccessProblem }: LobbyProps) {
  const { state, connection, send } = useRoom(token, room.sessionId, onAccessProblem);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [config, setConfig] = useState<RoundConfig>({
    scoringRule: 'EXACT', streakBonus: false, firstCorrectBonus: false,
  });

  const teams = state?.teams ?? [];
  const active = state?.phase === 'ACTIVE';
  const finished = state?.phase === 'SESSION_FINISHED';
  const blocked = sending || connection !== 'online' || !state || teams.length === 0;

  async function run(name: 'command:start_round' | 'command:end_round', final = false) {
    if (blocked) return;
    setSending(true);
    setError('');
    const problem = await send(name, name === 'command:end_round'
      ? { roundNumber: state.currentRoundNumber, final } : config);
    if (problem === 'UNAUTHORIZED') return onLeave(true);
    if (problem) setError(commandErrors[problem] ?? 'Il comando non è riuscito. Riprova.');
    setSending(false);
  }

  function newRoom() {
    const message = 'Vuoi lasciare questa partita e crearne un\'altra? Non potrai più riaprirla da qui.';
    if (teams.length === 0 || finished || window.confirm(message)) onNewRoom();
  }

  const start = (
    <div className="lobby__actions">
      <button type="button" className="ts-button" aria-disabled={blocked} onClick={() => run('command:start_round')}>
        {state?.phase === 'ROUND_ENDED' ? `Avvia il round ${state.currentRoundNumber + 1}` : 'Avvia il primo round'}
      </button>
      <p className="lobby__action-note">
        {!state ? 'Caricamento della partita…'
          : teams.length === 0 ? 'Serve almeno una squadra collegata.'
            : teams.length === 1 ? 'Gioca 1 squadra.' : `Giocano ${teams.length} squadre.`}
      </p>
    </div>
  );
  const problem = <p className="lobby__error" role="alert">{error}</p>;

  return (
    <>
      <AppBar context={
        <p className={`lobby__status lobby__status--${connection}`} role="status">
          <span className="lobby__dot" aria-hidden="true" />
          {connection === 'online' && state ? phaseLabels[state.phase]
            : connection === 'offline' ? 'Server non collegato, nuovo tentativo…' : 'Collegamento al server…'}
        </p>
      }>
        {state && state.phase !== 'LOBBY' && <Link to="/classifica">Classifica</Link>}
        {state && state.phase !== 'LOBBY' && <Link to="/docente/replay">Replay</Link>}
        <button type="button" onClick={newRoom}>Nuova partita</button>
        <button type="button" onClick={() => onLeave(false)}>Esci</button>
      </AppBar>

      {active ? (
        <main className="lobby">
          <RoundStatus state={state}>
            <button type="button" className="ts-button" aria-disabled={blocked}
              onClick={() => run('command:end_round')}>Chiudi il round</button>
            <button type="button" className="lobby__secondary" aria-disabled={blocked} aria-describedby="finish-note"
              onClick={() => run('command:end_round', true)}>Termina la partita</button>
          </RoundStatus>
          {problem}
          <QuestionView state={state}>
            <ol className="choices">
              {state.options?.map(option => (
                <li key={option.id} className="choice"><span className="choice__key">{option.id}</span>{option.text}</li>
              ))}
            </ol>
          </QuestionView>
          <p id="finish-note" className="lobby__action-note">
            È l'ultimo round? Usa Termina la partita: si può fare solo prima che scada il tempo.
          </p>
        </main>
      ) : finished ? (
        <main className="lobby">
          <section className="finale court">
            <h1>Classifica finale</h1>
            <Podium entries={state.leaderboard ?? []} />
          </section>
          <div className="lobby__columns">
            <Leaderboard entries={state.leaderboard ?? []} title="Tutte le squadre" />
            <div className="lobby__side">
              <SolutionCard state={state} />
              <Link to="/docente/replay" className="ts-button">Rivedi la partita</Link>
            </div>
          </div>
        </main>
      ) : state?.phase === 'ROUND_ENDED' ? (
        <main className="lobby lobby__columns">
          <div className="lobby__main">
            <Leaderboard entries={state.leaderboard ?? []} title={`Classifica dopo il round ${state.currentRoundNumber}`} />
            <SolutionCard state={state} />
          </div>
          <div className="lobby__side">
            {start}
            {problem}
            <RoundSetup config={config} onChange={setConfig} />
          </div>
        </main>
      ) : (
        <main className="lobby lobby__columns">
          <h1 className="visually-hidden">Lobby della partita</h1>
          <div className="lobby__main">
            <RoomCode code={room.code} />
            {state && <TeamList teams={teams} />}
          </div>
          <div className="lobby__side">
            {start}
            {problem}
            <RoundSetup config={config} onChange={setConfig} />
          </div>
        </main>
      )}
    </>
  );
}
