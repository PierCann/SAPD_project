import { useEffect, useState } from 'react';
import { getClockOffset } from '../api/sessions';

/** Millisecondi alla scadenza del round, corretti se l'orologio del dispositivo è sbagliato. */
export function useTimeLeft(expiresAt: number | null) {
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    let active = true;
    getClockOffset().then(value => active && setOffset(value)).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (expiresAt === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [expiresAt]);

  return expiresAt === null ? 0 : Math.max(0, expiresAt - now - offset);
}
