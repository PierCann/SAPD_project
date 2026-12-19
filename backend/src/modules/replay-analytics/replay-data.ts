import type { EventStorePort } from '../event-store/event-store.port';
import type { JsonObject } from '../event-store/game-memento';

export interface ReplaySnapshot {
  roundNumber: number;
  sequenceNumber: number;
  state: JsonObject;
}

// Bound both sources to the same committed group, even if a command arrives mid-read.
export async function replayData(store: Pick<EventStorePort, 'readEvents'>,
  sessionId: string, lastSequenceNumber: number, snapshots: ReplaySnapshot[]) {
  const stream = await store.readEvents(sessionId);
  // In particular, a TeamJoined commandId authorizes an M3 retry and must stay private.
  const events = stream.filter(event => event.sequenceNumber <= lastSequenceNumber)
    .map(({ sequenceNumber, type, payload, occurredAt }) => ({ sequenceNumber, type, payload, occurredAt }));
  return { sessionId, events, snapshots };
}
