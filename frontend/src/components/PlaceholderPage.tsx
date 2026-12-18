import { Link } from 'react-router';

interface Props {
  titolo: string;
  descrizione: string;
}

// Segnaposto per le schermate non ancora implementate.
export function PlaceholderPage({ titolo, descrizione }: Props) {
  return (
    <main className="page">
      <h1>{titolo}</h1>
      <p>{descrizione}</p>
      <p><em>Schermata da implementare.</em></p>
      <Link to="/">Torna all'inizio</Link>
    </main>
  );
}
