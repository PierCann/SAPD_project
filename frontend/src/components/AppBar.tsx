import type { ReactNode } from 'react';

interface Props {
  /** Contesto accanto al nome: squadra, codice della partita, stato. */
  context?: ReactNode;
  /** Collegamenti e azioni a destra. */
  children?: ReactNode;
}

/** Fascia in alto comune alle schermate di gioco. */
export function AppBar({ context, children }: Props) {
  return (
    <header className="bar">
      <p className="bar__name">Pattern Arena</p>
      {context && <div className="bar__context">{context}</div>}
      {children && <nav className="bar__links" aria-label="Partita">{children}</nav>}
    </header>
  );
}
