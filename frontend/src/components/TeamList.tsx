import type { Team } from '../types/session';

interface Props {
  teams: Team[];
}

/** Squadre entrate in lobby, aggiornate in tempo reale (event:team_joined). */
export function TeamList({ teams }: Props) {
  const ultima = teams.at(-1);

  return (
    <section className="team-list" aria-labelledby="team-list-title">
      <h2 id="team-list-title" className="team-list__title">
        Squadre collegate <span className="team-list__count">{teams.length}</span>
      </h2>
      {teams.length === 0 ? (
        <p className="team-list__empty">Nessuna squadra ancora. Proietta il codice e aspetta qualche secondo.</p>
      ) : (
        <ol className="team-list__items">
          {teams.map(team => (
            <li key={team.teamId} className="team-list__item">
              {team.teamName}
            </li>
          ))}
        </ol>
      )}
      <p className="visually-hidden" aria-live="polite">
        {ultima ? `È entrata la squadra ${ultima.teamName}. Squadre collegate: ${teams.length}.` : ''}
      </p>
    </section>
  );
}
