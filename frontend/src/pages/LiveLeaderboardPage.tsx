import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { AppBar } from '../components/AppBar';
import { Leaderboard } from '../components/Leaderboard';
import { Podium } from '../components/Podium';
import { RoundStatus } from '../components/RoundStatus';
import { useRoom } from '../socket/useRoom';
import { loadRoom, loadToken } from '../state/teacherStorage';
import type { Room } from '../types/session';

/** Classifica a tutto schermo da proiettare. Si aggiorna quando il docente chiude un round. */
export function LiveLeaderboardPage() {
  const [token] = useState(loadToken);
  const [room] = useState(loadRoom);
  if (!token || !room) return <Navigate to="/docente/lobby" replace />;
  return <Board token={token} room={room} />;
}

function Board({ token, room }: { token: string; room: Room }) {
  const navigate = useNavigate();
  // La lobby sa già gestire accesso scaduto e partita sparita.
  const { state, connection } = useRoom(token, room.sessionId, () => navigate('/docente/lobby', { replace: true }));
  const finished = state?.phase === 'SESSION_FINISHED';

  return (
    <>
    <AppBar><Link to="/docente/lobby">Torna alla partita</Link></AppBar>
    <main className="board court">
      {state?.phase !== 'ACTIVE' && <h1>{finished ? 'Classifica finale' : 'Classifica'}</h1>}
      {finished && state.leaderboard && <Podium entries={state.leaderboard} />}
      {connection === 'offline' && <p className="student__offline" role="status">Server non collegato, nuovo tentativo in corso…</p>}
      {state?.phase === 'LOBBY' && <p>La classifica compare dopo il primo round.</p>}
      {state?.phase === 'ACTIVE' && (
        <>
          <RoundStatus state={state} />
          <p>La classifica si aggiorna quando il docente chiude il round.</p>
        </>
      )}
      {state?.leaderboard && (
        <Leaderboard entries={state.leaderboard} title={finished ? 'Tutte le squadre' : `Dopo il round ${state.currentRoundNumber}`} />
      )}
    </main>
    </>
  );
}
