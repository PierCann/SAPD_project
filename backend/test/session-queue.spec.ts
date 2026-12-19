import { SessionQueue } from '../src/modules/game-engine/session-queue';

it('serializes each session, isolates failures and releases idle queues', async () => {
  const queue = new SessionQueue();
  const order: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const first = queue.run('a', async () => {
    order.push('start');
    await gate;
    order.push('end');
  });
  const error = new Error('failed');
  const second = queue.run('a', () => { order.push('throw'); throw error; });
  const third = queue.run('a', async () => { order.push('reject'); throw error; });
  const last = queue.run('a', () => { order.push('last'); return 42; });
  const other = queue.run('b', () => { order.push('other'); });
  expect(queue.size).toBe(2);
  await other;
  expect(queue.size).toBe(1);
  expect(order).toEqual(['start', 'other']);
  release();
  await Promise.all([first, expect(second).rejects.toBe(error), expect(third).rejects.toBe(error),
    expect(last).resolves.toBe(42)]);
  expect(order).toEqual(['start', 'other', 'end', 'throw', 'reject', 'last']);
  expect(queue.size).toBe(0);
});
