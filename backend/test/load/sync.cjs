const { io } = require('socket.io-client');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const base = 'http://127.0.0.1:18080';
async function api(path, body, token, status = 200) {
  const response = await fetch(base + '/api/' + path, {
    method: body ? 'POST' : 'GET', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', Cookie: 'qa=private-marker',
      ...(token && { Authorization: 'Bearer ' + token }) },
  });
  if (response.status !== status) throw new Error('HTTP ' + response.status);
  return response.json();
}
async function run() {
  const email = 'qa@example.org', password = process.env.QA_PASSWORD;
  await api('auth/login', { email, password: password + 'x' }, null, 401);
  const { token } = await api('auth/login', { email, password });
  const { sessionId, code } = await api('sessions', {}, token, 201);
  const commandId = randomUUID();
  await api('sessions/' + code + '/join', { teamName: 'QA', commandId }, null, 201);
  const socket = io(base, { auth: { sessionId, token }, transports: ['websocket'],
    reconnectionDelay: 500, reconnectionDelayMax: 1000, randomizationFactor: 0, reconnectionAttempts: 3 });
  let drops = 0, pings = 0;
  socket.on('disconnect', () => drops++);
  socket.io.engine.on('handshake', ({ pingInterval, pingTimeout }) => console.log({ pingInterval, pingTimeout }));
  socket.io.on('ping', () => pings++);
  try {
    await once(socket, 'connect', { signal: AbortSignal.timeout(5000) });
    await delay(66000);
    console.log({ idleSeconds: 66, drops, pings });
    if (drops || pings < 2) throw new Error('Heartbeat');
    const reconnected = once(socket, 'connect', { signal: AbortSignal.timeout(5000) });
    const start = performance.now();
    socket.io.engine.transport.ws.terminate();
    await reconnected;
    const connected = performance.now();
    const result = await socket.timeout(5000).emitWithAck('session:sync', { sessionId, lastSequenceNumber: 0 });
    const end = performance.now();
    console.log({ totalMs: end - start, syncMs: end - connected });
    if (end - start >= 5000 || !result.ok || result.state.lastSequenceNumber !== 1 ||
        result.state.teams[0].teamName !== 'QA') throw new Error('Sync');
    const ack = await socket.timeout(5000).emitWithAck('command:start_round', { sessionId, commandId: randomUUID() });
    const replay = await api('sessions/' + sessionId + '/replay', undefined, token);
    if (!ack.ok || replay.events.length !== 2) throw new Error('Replay');
    console.log('Replay OK');
  } finally { socket.close(); }
}
run().catch(error => { console.error(error.name, error.message.slice(0, 25)); process.exitCode = 1; });
