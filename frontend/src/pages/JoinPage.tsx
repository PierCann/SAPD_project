import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { ApiError } from '../api/http';
import { joinRoom } from '../api/sessions';
import { newId } from '../newId';
import { loadLastTeam, loadTeam, saveTeam } from '../state/studentStorage';
import './TeacherLoginPage.css';

const errors: Record<number, string> = {
  400: 'Controlla codice e nome: il nome può avere al massimo 64 caratteri.',
  404: 'Nessuna partita con questo codice. Controllalo sullo schermo del docente.',
  409: 'Il nome è già usato oppure la partita è già iniziata. Prova un altro nome o chiedi al docente.',
};

/** Pagina iniziale: una squadra entra con il codice proiettato dal docente. */
export function JoinPage() {
  const navigate = useNavigate();
  const notice = (useLocation().state as { notice?: string } | null)?.notice;
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [lastTeam] = useState(loadLastTeam);
  // Se la rete cade, ripetere gli stessi dati con lo stesso id non crea una seconda squadra.
  const attempt = useRef({ key: '', commandId: '' });

  if (loadTeam()) return <Navigate to="/studente/round" replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const data = new FormData(event.currentTarget);
    const code = String(data.get('code')).replace(/\s/g, '').toUpperCase();
    const teamName = String(data.get('teamName')).trim();
    if (!code || !teamName) return setError('Scrivi il codice e il nome della squadra.');
    const key = `${code}\n${teamName}`;
    if (attempt.current.key !== key) attempt.current = { key, commandId: newId() };
    setSending(true);
    setError('');
    try {
      const joined = await joinRoom(code, teamName, attempt.current.commandId);
      saveTeam({ ...joined, teamName });
      navigate('/studente/round', { replace: true });
    } catch (cause) {
      setError((cause instanceof ApiError && errors[cause.status]) || 'Il server non risponde. Riprova tra qualche secondo.');
      setSending(false);
    }
  }

  return (
    <main className="login court">
      <div className="login__intro-block">
      <h1 className="login__title">Pattern Arena</h1>
      <p className="login__intro">Leggete il codice, trovate il pattern, rispondete prima che scada il tempo.</p>
      </div>
      <div className="login__panel">
      {notice && !error && <p className="login__notice" role="status">{notice}</p>}
      <form className="login__form" onSubmit={submit}>
        <label className="login__field">
          <span>Codice sullo schermo del docente</span>
          <input name="code" className="login__code" autoComplete="off" autoCapitalize="characters" spellCheck={false}
            required maxLength={12} aria-describedby="join-error" />
        </label>
        <label className="login__field">
          <span>Nome della squadra</span>
          <input name="teamName" autoComplete="off" required maxLength={64} aria-describedby="join-error" />
        </label>
        <p id="join-error" className="login__error" role="alert">{error}</p>
        <button type="submit" className="ts-button" aria-disabled={sending}>
          {sending ? 'Ingresso in corso…' : 'Entra in partita'}
        </button>
      </form>
      {lastTeam && !notice && (
        <p className="login__other">
          <button type="button" className="lobby__secondary" onClick={() => {
            saveTeam(lastTeam);
            navigate('/studente/round', { replace: true });
          }}>Rientra come {lastTeam.teamName}</button>
        </p>
      )}
      <p className="login__other"><Link to="/docente/lobby">Sei il docente? Crea una partita</Link></p>
      </div>
    </main>
  );
}
