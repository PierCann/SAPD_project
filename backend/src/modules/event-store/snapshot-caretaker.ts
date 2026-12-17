import type { GameMemento } from './game-memento';
import type { EventStorePort } from './event-store.port';

type SnapshotStore = Pick<EventStorePort, 'saveSnapshot' | 'getByRound' | 'findClosestAtOrBefore'>;

export class SnapshotCaretaker {
  constructor(private readonly store: SnapshotStore, private readonly sessionId: string) {}

  save(snapshot: GameMemento): Promise<void> {
    if (snapshot.sessionId !== this.sessionId) throw new Error('Snapshot session mismatch');
    return this.store.saveSnapshot(snapshot);
  }

  getByRound(roundNumber: number) {
    return this.store.getByRound(this.sessionId, roundNumber);
  }

  findClosestAtOrBefore(sequenceNumber: number) {
    return this.store.findClosestAtOrBefore(this.sessionId, sequenceNumber);
  }
}
