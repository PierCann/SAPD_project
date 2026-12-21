import type { LeaderboardEntry } from '../types/session';

interface Props {
  entries: LeaderboardEntry[];
  title: string;
  /** Squadra da mettere in evidenza. */
  ownTeamId?: string;
}

/** Posizione, squadra, punti presi nell'ultimo round e totale. A pari punti la posizione è la stessa. */
export function Leaderboard({ entries, title, ownTeamId }: Props) {
  return (
    <table className="leaderboard">
      <caption>{title}</caption>
      <thead>
        <tr><th scope="col">Pos.</th><th scope="col">Squadra</th><th scope="col">Ultimo round</th><th scope="col">Punti</th></tr>
      </thead>
      <tbody>
        {entries.map(({ teamId, teamName, score, lastRoundDelta }) => (
          <tr key={teamId} className={teamId === ownTeamId ? 'leaderboard__own' : undefined}>
            <td>{entries.findIndex(entry => entry.score === score) + 1}</td>
            <th scope="row">{teamName}{teamId === ownTeamId && <span className="leaderboard__you"> (voi)</span>}</th>
            <td>{lastRoundDelta > 0 ? `+${lastRoundDelta}` : '0'}</td>
            <td>{score}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
