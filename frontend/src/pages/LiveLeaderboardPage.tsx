import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { Leaderboard } from '../components/Leaderboard';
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
    <main className="board">
      <header className="board__bar">
        <h1>{finished ? 'Classifica finale' : 'Classifica'}</h1>
        <Link to="/docente/lobby">Torna alla partita</Link>
      </header>
      {connection === 'offline' && <p className="student__offline" role="status">Server non collegato, nuovo tentativo in corso…</p>}
      {state?.phase === 'LOBBY' && <p>La classifica compare dopo il primo round.</p>}
      {state?.phase === 'ACTIVE' && (
        <>
          <p>La classifica si aggiorna quando il docente chiude il round.</p>
          <RoundStatus state={state} />
        </>
      )}
      {state?.leaderboard && (
        <Leaderboard entries={state.leaderboard} title={`Dopo il round ${state.currentRoundNumber}`} />
      )}
    </main>
  );
}
