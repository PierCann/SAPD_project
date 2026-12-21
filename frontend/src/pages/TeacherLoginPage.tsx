import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { ApiError } from '../api/http';
import { login } from '../api/sessions';
import { loadToken, saveToken } from '../state/teacherStorage';
import './TeacherLoginPage.css';

export function TeacherLoginPage() {
  const navigate = useNavigate();
  const expired = (useLocation().state as { expired?: boolean } | null)?.expired === true;
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  if (loadToken()) return <Navigate to="/docente/lobby" replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const data = new FormData(event.currentTarget);
    setSending(true);
    setError('');
    try {
      saveToken(await login(String(data.get('email')).trim(), String(data.get('password'))));
      navigate('/docente/lobby', { replace: true });
    } catch (cause) {
      const rejected = cause instanceof ApiError && (cause.status === 401 || cause.status === 400);
      setError(rejected
        ? 'Email o password non corretti.'
        : 'Il server non risponde. Controlla che sia acceso e riprova.');
      setSending(false);
      if (rejected) passwordRef.current?.select();
    }
  }

  return (
    <main className="login court">
      <div className="login__intro-block">
      <h1 className="login__title">Accesso docente</h1>
      <p className="login__intro">Entra per creare una partita e proiettare il codice in aula.</p>
      </div>
      <div className="login__panel">
      {expired && !error && <p className="login__notice" role="status">L'accesso è scaduto. Entra di nuovo per continuare.</p>}
      <form className="login__form" onSubmit={submit}>
        <label className="login__field">
          <span>Email</span>
          <input name="email" type="email" autoComplete="username" required maxLength={254} />
        </label>
        <label className="login__field">
          <span>Password</span>
          <input ref={passwordRef} name="password" type="password" autoComplete="current-password" required maxLength={1024}
            aria-invalid={error ? true : undefined} aria-describedby="login-error" />
        </label>
        <p id="login-error" className="login__error" role="alert">{error}</p>
        <button type="submit" className="ts-button" aria-disabled={sending}>
          {sending ? 'Accesso in corso…' : 'Accedi'}
        </button>
      </form>
      <p className="login__other"><Link to="/">Sei una squadra? Entra con il codice</Link></p>
      </div>
    </main>
  );
}
