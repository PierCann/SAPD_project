import type { CSSProperties } from 'react';
import type { LeaderboardEntry } from '../types/session';
import { placeOf } from './Podium';

interface Props {
  entries: LeaderboardEntry[];
  title: string;
  /** Squadra da mettere in evidenza. */
  ownTeamId?: string;
}

/** Classifica a corsie: la parte colorata di ogni riga è in proporzione ai punti della prima. */
export function Leaderboard({ entries, title, ownTeamId }: Props) {
  const best = Math.max(1, ...entries.map(entry => entry.score));
  return (
    <table className="leaderboard">
      <caption>{title}</caption>
      <thead>
        <tr><th scope="col">Pos.</th><th scope="col">Squadra</th><th scope="col">Ultimo round</th><th scope="col">Punti</th></tr>
      </thead>
      <tbody>
        {entries.map(({ teamId, teamName, score, lastRoundDelta }) => (
          <tr key={teamId} className={teamId === ownTeamId ? 'leaderboard__own' : undefined}
            style={{ '--share': `${(score / best) * 100}%` } as CSSProperties}>
            <td>{placeOf(entries, score)}</td>
            <th scope="row">{teamName}{teamId === ownTeamId && <span className="leaderboard__you"> (voi)</span>}</th>
            <td>{lastRoundDelta > 0 ? `+${lastRoundDelta}` : '0'}</td>
            <td>{score}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
