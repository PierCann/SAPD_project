/** Lettere delle risposte, dal formato singolo o da quello multiplo. */
export function answerList({ answerId, answerIds }: { answerId?: string; answerIds?: string[] }): string[] {
  return answerIds ?? (answerId ? [answerId] : []);
}

const list = new Intl.ListFormat('it', { type: 'conjunction' });
/** "A", "A e C", "A, B e D". */
export const joinIds = (ids: string[]) => list.format(ids);
