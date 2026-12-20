// Loaded exclusively in the disposable QA container. The FIFO may change async context.
const { GameGateway } = require('../dist/modules/transport/game.gateway');
const { Game } = require('../dist/modules/game-engine/game');
const { AsyncLocalStorage } = require('node:async_hooks');
const { SessionQueue } = require('../dist/modules/game-engine/session-queue');
const context = new AsyncLocalStorage();
const { run } = SessionQueue.prototype;
SessionQueue.prototype.run = function (id, task) {
  const sample = context.getStore();
  const queued = performance.now();
  return run.call(this, id, () => {
    if (sample) sample.queueMs = performance.now() - queued;
    return task();
  });
};
const { handleConnection, afterInit } = GameGateway.prototype;
GameGateway.prototype.handleConnection = function (socket) {
  const { on } = socket;
  socket.on = function (name, listener) {
    if (!name.startsWith('command:')) return on.call(this, name, listener);
    return on.call(this, name, (body, ack) => {
      const sample = { start: performance.now() };
      return context.run(sample, () => listener(body, result => {
        ack({ ...result, validationMs: sample.duration, queueMs: sample.queueMs });
      }));
    });
  };
  return handleConnection.call(this, socket);
};
const { decide } = Game.prototype;
Game.prototype.decide = function (command) {
  const decision = decide.call(this, command);
  const sample = context.getStore();
  if (sample) sample.duration = performance.now() - sample.start;
  return decision;
};
GameGateway.prototype.afterInit = function (io) {
  const { to } = io;
  io.to = function (name) {
    const room = to.call(this, name);
    const emit = room.emit.bind(room);
    room.emit = (event, data) => emit(event, { ...data, emittedAt: Date.now() });
    return room;
  };
  return afterInit.call(this, io);
};
