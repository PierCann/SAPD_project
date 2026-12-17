import { readFileSync } from 'node:fs';
import { GameMemento } from '../src/modules/event-store/game-memento';
import { SnapshotCaretaker } from '../src/modules/event-store/snapshot-caretaker';

it('copies and freezes nested objects and arrays', () => {
  const state = { teams: [{ score: 100 }] };
  const snapshot = new GameMemento('s', 1, 5, state);
  state.teams[0].score++;
  expect(snapshot.state).toEqual({ teams: [{ score: 100 }] });
  const teams = snapshot.state.teams as typeof state.teams;
  expect(() => { teams[0].score++; }).toThrow();
  expect(() => teams.pop()).toThrow();
  expect(Object.isFrozen(snapshot)).toBe(true);
});

it('scopes snapshot storage and both lookups to the caretaker session', async () => {
  const snapshot = new GameMemento('s', 1, 5, {});
  const store = {
    saveSnapshot: jest.fn(), getByRound: jest.fn().mockResolvedValue(snapshot),
    findClosestAtOrBefore: jest.fn().mockResolvedValue(snapshot),
  };
  const caretaker = new SnapshotCaretaker(store, 's');
  await caretaker.save(snapshot);
  expect(store.saveSnapshot).toHaveBeenCalledWith(snapshot);
  expect(await caretaker.getByRound(1)).toBe(snapshot);
  expect(store.getByRound).toHaveBeenCalledWith('s', 1);
  expect(await caretaker.findClosestAtOrBefore(7)).toBe(snapshot);
  expect(store.findClosestAtOrBefore).toHaveBeenCalledWith('s', 7);
  expect(() => caretaker.save(new GameMemento('other', 1, 5, {}))).toThrow();
});

it.each(['event-store.port', 'game-memento', 'snapshot-caretaker'])('%s stays infrastructure-free', file => {
  const source = readFileSync(`src/modules/event-store/${file}.ts`, 'utf8');
  expect(source).not.toMatch(/['"](?:pg|@nestjs\/websockets|socket\.io)(?:\/|['"])/);
});
