import { Link } from 'react-router';
import { BackendStatus } from '../components/BackendStatus';

export function HomePage() {
  return (
    <main className="page">
      <h1>Pattern Arena</h1>
      <BackendStatus />
      <nav aria-label="Schermate in sviluppo">
        <ul>
          <li><Link to="/docente/lobby">Lobby del docente</Link></li>
          <li><Link to="/studente/round">Round dello studente</Link></li>
          <li><Link to="/classifica">Classifica in tempo reale</Link></li>
          <li><Link to="/docente/replay">Replay e debriefing</Link></li>
        </ul>
      </nav>
    </main>
  );
}
