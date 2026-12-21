import { useState } from 'react';
import { useNavigate, Link, Navigate } from 'react-router';
import { ApiError } from '../api/http';
import { createRoom } from '../api/sessions';
import { Leaderboard } from '../components/Leaderboard';
import { QuestionView } from '../components/QuestionView';
import { RoomCode } from '../components/RoomCode';
import { RoundSetup } from '../components/RoundSetup';
import { RoundStatus } from '../components/RoundStatus';
import { SolutionCard } from '../components/SolutionCard';
import { TeamList } from '../components/TeamList';
import { useRoom, type AccessProblem } from '../socket/useRoom';
import { clearRoom, clearToken, loadRoom, loadToken, saveRoom } from '../state/teacherStorage';
import type { Room, SessionPhase } from '../types/session';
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
    <main className="new-room">
      <h1 className="new-room__title">Nuova partita</h1>
      <p className="new-room__intro">Ottieni un codice da proiettare: le squadre lo useranno per entrare.</p>
      {(error || notice) && <p className={error ? 'lobby__error' : 'new-room__notice'} role="alert">{error || notice}</p>}
      <div className="new-room__actions">
        <button type="button" className="ts-button" aria-disabled={creating} onClick={create}>
          {creating ? 'Creazione in corso…' : 'Crea la partita'}
        </button>
        <button type="button" className="lobby__secondary" onClick={() => onLeave(false)}>Esci</button>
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

// Layout: una decisione (avviare o chiudere il round)
// con le prove accanto (codice, squadre) e il dettaglio del round di lato.
function Lobby({ token, room, onNewRoom, onLeave, onAccessProblem }: LobbyProps) {
  const { state, connection, send } = useRoom(token, room.sessionId, onAccessProblem);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const teams = state?.teams ?? [];
  const active = state?.phase === 'ACTIVE';
  const finished = state?.phase === 'SESSION_FINISHED';
  const blocked = sending || connection !== 'online' || !state || teams.length === 0;

  async function run(name: 'command:start_round' | 'command:end_round', final = false) {
    if (blocked) return;
    setSending(true);
    setError('');
    const problem = await send(name, name === 'command:end_round'
      ? { roundNumber: state.currentRoundNumber, final } : {});
    if (problem === 'UNAUTHORIZED') return onLeave(true);
    if (problem) setError(commandErrors[problem] ?? 'Il comando non è riuscito. Riprova.');
    setSending(false);
  }

  function newRoom() {
    const message = 'Vuoi lasciare questa partita e crearne un\'altra? Non potrai più riaprirla da qui.';
    if (teams.length === 0 || finished || window.confirm(message)) onNewRoom();
  }

  function note() {
    if (!state) return 'Caricamento della partita…';
    if (teams.length === 0) return 'Serve almeno una squadra collegata.';
    if (active) return 'Per finire la partita usa Termina adesso: dopo aver chiuso il round serve giocarne un altro.';
    return `${teams.length === 1 ? 'Gioca 1 squadra' : `Giocano ${teams.length} squadre`}. Il round dura 30 secondi.`;
  }

  return (
    <main className={`ts-spotlight lobby${!state || state.phase === 'LOBBY' ? '' : ' lobby--playing'}`}>
      <h1 className="title">{!state || state.phase === 'LOBBY' ? 'Lobby della partita' : `Partita ${room.code}`}</h1>

      <div className="scope">
        <p className={`lobby__status lobby__status--${connection}`} role="status">
          <span className="lobby__dot" aria-hidden="true" />
          {connection === 'online' && state ? phaseLabels[state.phase]
            : connection === 'offline' ? 'Server non collegato, nuovo tentativo in corso…' : 'Collegamento al server…'}
        </p>
        <div className="lobby__links">
          {state && state.phase !== 'LOBBY' && <Link to="/classifica">Classifica da proiettare</Link>}
          {state && state.phase !== 'LOBBY' && <Link to="/docente/replay">Replay</Link>}
          <button type="button" onClick={newRoom}>Nuova partita</button>
          <button type="button" onClick={() => onLeave(false)}>Esci</button>
        </div>
      </div>

      <div className="work">
        {(!state || state.phase === 'LOBBY') && <RoomCode code={room.code} />}
        {state?.phase === 'LOBBY' && <TeamList teams={teams} />}
        {active && (
          <QuestionView state={state}>
            <ol className="choices">
              {state.options?.map(option => (
                <li key={option.id} className="choice"><span className="choice__key">{option.id}</span>{option.text}</li>
              ))}
            </ol>
          </QuestionView>
        )}
        {state?.leaderboard && (
          <>
            <SolutionCard state={state} />
            <Leaderboard entries={state.leaderboard}
              title={finished ? 'Classifica finale' : `Classifica dopo il round ${state.currentRoundNumber}`} />
          </>
        )}
      </div>

      <div className="detail">
        {active ? <RoundStatus state={state} /> : !finished && <RoundSetup />}
      </div>

      <div className="actions">
        {!finished && (
          <button type="button" className="ts-button" aria-disabled={blocked}
            onClick={() => run(active ? 'command:end_round' : 'command:start_round')}>
            {active ? 'Chiudi il round'
              : state?.phase === 'ROUND_ENDED' ? `Avvia il round ${state.currentRoundNumber + 1}` : 'Avvia il primo round'}
          </button>
        )}
        {active && (
          <button type="button" className="lobby__secondary" aria-disabled={blocked}
            onClick={() => run('command:end_round', true)}>Termina la partita</button>
        )}
        {finished && <Link to="/docente/replay" className="ts-button">Rivedi la partita</Link>}
        <p className="lobby__action-note">{finished ? 'La partita è finita.' : note()}</p>
        <p className="lobby__error" role="alert">{error}</p>
      </div>
    </main>
  );
}
