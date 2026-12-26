// La squadra resta nella scheda del browser, così schede diverse possono avere squadre diverse.
// Una copia in localStorage permette di rientrare se il telefono chiude la scheda.
const TEAM = 'pattern-arena.squadra';
const ANSWER = 'pattern-arena.squadra.risposta';

export interface JoinedTeam {
  token: string;
  sessionId: string;
  teamId: string;
  teamName: string;
}

function read(storage: Storage): JoinedTeam | null {
  try {
    const team = JSON.parse(storage.getItem(TEAM) ?? 'null') as Partial<JoinedTeam> | null;
    return typeof team?.token === 'string' && typeof team.sessionId === 'string' &&
      typeof team.teamId === 'string' && typeof team.teamName === 'string' ? team as JoinedTeam : null;
  } catch {
    return null;
  }
}

export const loadTeam = () => read(sessionStorage);
/** Ultima squadra usata su questo dispositivo, anche da una scheda ormai chiusa. */
export const loadLastTeam = () => read(localStorage);

export function saveTeam(team: JoinedTeam) {
  sessionStorage.setItem(TEAM, JSON.stringify(team));
  localStorage.setItem(TEAM, JSON.stringify(team));
}

export function clearTeam() {
  const current = loadTeam();
  if (!current || loadLastTeam()?.teamId === current.teamId) localStorage.removeItem(TEAM);
  sessionStorage.removeItem(TEAM);
}

// Il server non rimanda la risposta scelta: la ricordiamo qui per mostrarla dopo un ricaricamento.
export function saveAnswer(sessionId: string, roundNumber: number, answerIds: string[]) {
  sessionStorage.setItem(ANSWER, JSON.stringify([sessionId, roundNumber, answerIds]));
}

export function loadAnswer(sessionId: string, roundNumber: number): string[] {
  try {
    const [session, round, saved] = JSON.parse(sessionStorage.getItem(ANSWER) ?? '[]') as unknown[];
    if (session !== sessionId || round !== roundNumber) return [];
    // Prima si salvava una lettera sola, senza elenco.
    return (Array.isArray(saved) ? saved : [saved]).filter(id => typeof id === 'string');
  } catch {
    return [];
  }
}
