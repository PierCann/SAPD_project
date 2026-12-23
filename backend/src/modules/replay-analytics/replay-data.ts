import type { EventStorePort } from '../event-store/event-store.port';
import { ReplayIterator } from './replay-iterator';
import { calculateReplayStatistics } from './replay-statistics';

export class ReplayQueryHandler {
  constructor(private readonly store: Pick<EventStorePort, 'readEvents' | 'readSnapshots'>) {}

  async execute(sessionId: string, lastSequenceNumber: number) {
    // Both reads share the committed projection boundary even during live play.
    const [stream, snapshots] = await Promise.all([
      this.store.readEvents(sessionId),
      this.store.readSnapshots(sessionId, lastSequenceNumber),
    ]);
    const facts = stream.filter(event => event.sequenceNumber <= lastSequenceNumber);
    if (facts.length !== lastSequenceNumber) throw new Error('Incomplete replay');
    const state = new ReplayIterator(sessionId, facts, snapshots).seek(lastSequenceNumber);
    // Never return command keys (including join retries) or actor metadata.
    return {
      sessionId,
      events: facts.map(({ sequenceNumber, type, payload, occurredAt }) => {
        const { challengeId, catalogEntry, requestedType, ...visible } = payload;
        return { sequenceNumber, type, payload: visible, occurredAt };
      }),
      snapshots: snapshots.map(({ roundNumber, sequenceNumber, state }) => ({ roundNumber, sequenceNumber, state })),
      statistics: calculateReplayStatistics(facts, state),
    };
  }
}
