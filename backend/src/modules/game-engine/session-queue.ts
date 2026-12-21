export class SessionQueue {
  private readonly tails = new Map<string, Promise<void>>();

  get size() { return this.tails.size; }

  async run<T>(sessionId: string, task: () => T | Promise<T>): Promise<T> {
    const previous = this.tails.get(sessionId) ?? Promise.resolve();
    const result = previous.then(task);
    // Only the caller observes rejection. Later tasks always get a fulfilled tail.
    const tail = result.then(() => undefined, () => undefined);
    this.tails.set(sessionId, tail);
    try {
      return await result;
    } finally {
      if (this.tails.get(sessionId) === tail) this.tails.delete(sessionId);
    }
  }
}
