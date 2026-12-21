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
    if (!sample?.steps) return task();
    const start = performance.now();
    return task().finally(() => {
      sample.steps.lock = performance.now() - start;
      collect(sample.steps);
    });
  });
};
const { handleConnection, afterInit } = GameGateway.prototype;
GameGateway.prototype.handleConnection = function (socket) {
  const { on } = socket;
  socket.on = function (name, listener) {
    if (!name.startsWith('command:')) return on.call(this, name, listener);
    return on.call(this, name, (body, ack) => {
      const sample = { start: performance.now() };
      if (name === 'command:submit_answer') sample.steps = {};
      return context.run(sample, () => listener(body, result => {
        const start = performance.now();
        ack({ ...result, validationMs: sample.duration, queueMs: sample.queueMs });
        if (sample.steps) {
          sample.steps.ack = performance.now() - start;
          sample.steps.afterDecision = start - sample.start - sample.duration;
          sample.sent = true;
        }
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

const samples = [];
function collect(steps) {
  samples.push(steps);
  if (samples.length !== 245) return;
  const report = {};
  for (const key of new Set(samples.flatMap(s => Object.keys(s)))) {
    const times = samples.map(s => s[key] ?? 0).sort((a, b) => a - b);
    report[key] = [times.reduce((a, b) => a + b) / times.length, times[Math.ceil(times.length * .95) - 1]]
      .map(x => +x.toFixed(3));
  }
  console.log('QA_TIMES', JSON.stringify(report));
  samples.length = 0;
}

// Measure promise-based queries once. Pool.query delegates to Client.query with a callback.
function measure(target, method, label) {
  const original = target[method];
  target[method] = function (...args) {
    const sample = context.getStore();
    if (!sample?.steps || (method === 'query' && typeof args.at(-1) === 'function')) {
      return original.apply(this, args);
    }
    const key = (sample.sent ? 'post_' : '') + (label || sqlName(args[0]));
    const start = performance.now();
    const finish = () => {
      sample.steps[key] = (sample.steps[key] || 0) + performance.now() - start;
    };
    const result = original.apply(this, args);
    if (result?.finally) return result.finally(finish);
    finish();
    return result;
  };
}

function sqlName(query) {
  const sql = (query.text || query).trim();
  if (query.name === 'command-state') return 'commandState';
  if (sql.startsWith('WITH')) return 'atomicWrite';
  if (sql.startsWith('SELECT')) {
    if (sql.includes('FROM domain_events')) return 'retry';
    if (sql.includes('FROM sessions')) return 'ownership';
    return 'teams';
  }
  return sql.match(/^(?:INSERT INTO |UPDATE )?(\w+)/)[1];
}

const { Client, Pool } = require('pg');
const { TeacherRoomObserver, SessionRoomObserver } = require('../dist/modules/transport/room-observers');
measure(Pool.prototype, 'query');
measure(Client.prototype, 'query');
measure(Game, 'restore', 'restore');
measure(Game.prototype, 'decide', 'decide');
measure(TeacherRoomObserver.prototype, 'notify', 'teacher');
measure(SessionRoomObserver.prototype, 'notify', 'session');
