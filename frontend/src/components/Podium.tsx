import type { LeaderboardEntry } from '../types/session';

/** Posizione in classifica; a pari punti è la stessa. */
export const placeOf = (entries: LeaderboardEntry[], score: number) =>
  entries.findIndex(entry => entry.score === score) + 1;

/** Prime tre squadre a fine partita. L'altezza segue la posizione, quindi i pari merito sono alla pari. */
export function Podium({ entries }: { entries: LeaderboardEntry[] }) {
  return (
    <ol className="podium" aria-label="Podio">
      {entries.slice(0, 3).map(({ teamId, teamName, score }, i) => {
        const place = placeOf(entries, score);
        return (
          <li key={teamId} className={`podium__step podium__step--${place}`} style={{ order: [1, 0, 2][i] }}>
            <p className="podium__team">{teamName}</p>
            <div className="podium__block">
              <span className="podium__place">{place}º</span>
              <span className="podium__score">{score} punti</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
