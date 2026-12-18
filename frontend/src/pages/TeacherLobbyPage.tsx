import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { RoomCode } from '../components/RoomCode';
import { RoundSetup } from '../components/RoundSetup';
import { TeamList } from '../components/TeamList';
import { mockSession, useMockTeams } from '../state/mockLobby';
import type { SessionConfig } from '../types/session';
import './TeacherLobbyPage.css';

// Layout: una decisione (avviare la partita)
// con le prove accanto (codice, squadre) e le impostazioni con il loro effetto.
export function TeacherLobbyPage() {
  const teams = useMockTeams();
  const [config, setConfig] = useState<SessionConfig>(mockSession.config);
  const [avvio, setAvvio] = useState<'bozza' | 'richiesto'>('bozza');

  const nessunaSquadra = teams.length === 0;

  // Il pulsante premuto si disattiva: il focus passa all'azione successiva e poi torna indietro.
  const avviaRef = useRef<HTMLButtonElement>(null);
  const annullaRef = useRef<HTMLButtonElement>(null);
  const avvioPrecedente = useRef(avvio);
  useEffect(() => {
    if (avvioPrecedente.current === avvio) return;
    avvioPrecedente.current = avvio;
    (avvio === 'richiesto' ? annullaRef : avviaRef).current?.focus();
  }, [avvio]);

  return (
    <main className="ts-spotlight lobby">
      <h1 className="title">Lobby della partita</h1>

      <div className="scope">
        <p className="lobby__status">
          <span className="lobby__dot" aria-hidden="true" />
          {avvio === 'bozza' ? 'In attesa delle squadre' : 'Avvio richiesto'}
        </p>
        <p className="lobby__sample">Dati di esempio: il server non gestisce ancora le partite.</p>
        <Link to="/" className="lobby__back">Tutte le schermate</Link>
      </div>

      <div className="work">
        <RoomCode code={mockSession.code} />
        <TeamList teams={teams} />
      </div>

      <div className="detail">
        <RoundSetup config={config} disabled={avvio !== 'bozza'} onChange={setConfig} />
      </div>

      <div className="actions">
        <button
          type="button"
          ref={avviaRef}
          className="ts-button"
          disabled={nessunaSquadra || avvio !== 'bozza'}
          onClick={() => setAvvio('richiesto')}
        >
          Avvia il primo round
        </button>
        <p className="lobby__action-note" role="status">
          {avvio === 'richiesto'
            ? 'Esempio: qui partirà il comando command:start_round. Il round non è stato avviato.'
            : nessunaSquadra
              ? 'Serve almeno una squadra collegata.'
              : `${teams.length === 1 ? 'Gioca 1 squadra' : `Giocano ${teams.length} squadre`}.`}
        </p>
        {avvio === 'richiesto' && (
          <button ref={annullaRef} type="button" className="lobby__undo" onClick={() => setAvvio('bozza')}>
            Torna alle impostazioni
          </button>
        )}
      </div>
    </main>
  );
}
