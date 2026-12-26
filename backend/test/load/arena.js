import http from 'k6/http';
import ws from 'k6/ws';
import { Trend, Rate, Counter } from 'k6/metrics';
import exec from 'k6/execution';

const base = __ENV.BASE;
const rounds = 5, teams = 49;
const validation = new Trend('validation_ms', true);
const propagation = new Trend('propagation_ms', true);
const queue = new Trend('queue_ms', true);
const ack = new Trend('ack_ms', true);
const errors = new Rate('vu_errors');
const timeouts = new Rate('vu_timeouts');
const commands = new Counter('commands');
const deliveries = new Counter('deliveries');

export const options = {
  scenarios: { arena: { executor: 'per-vu-iterations', vus: teams + 1, iterations: 1, maxDuration: '90s' } },
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
  thresholds: {
    validation_ms: ['p(95)<=200'], propagation_ms: ['p(95)<=300'],
    http_req_failed: ['rate==0'], vu_errors: ['rate==0'], vu_timeouts: ['rate==0'],
    commands: ['count==' + rounds * (teams + 2)],
    deliveries: ['count==' + (rounds * (2 * (teams + 1) + teams) + teams + 1)],
  },
};

function post(path, body, token) {
  const res = http.post(base + '/api/' + path, JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
  });
  if (res.status < 200 || res.status >= 300) throw new Error('Setup HTTP ' + res.status);
  return res.json();
}

export function setup() {
  const { token } = post('auth/login', { email: 'qa@example.org', password: __ENV.QA_PASSWORD });
  const { sessionId, code } = post('sessions', {}, token);
  const tokens = [token];
  for (let i = 1; i <= teams; i++) {
    tokens.push(post('sessions/' + code + '/join', { teamName: 'Team ' + i, commandId: crypto.randomUUID() }).token);
  }
  return { sessionId, tokens };
}

export default function ({ sessionId, tokens }) {
  const index = exec.vu.idInTest - 1;
  const teacher = index === 0;
  let completed = false, expired = false, failed = false;
  const pending = new Map();
  let id = 0;
  try {
    ws.connect(base.replace(/^http/, 'ws') + '/socket.io/?EIO=4&transport=websocket', {}, socket => {
      function send(name, data = {}) {
        if (name === 'start_round' && __ENV.CONFIGURED === '1') {
          data = { challengeType: 'TROVA_ERRORE', scoringRule: 'SPEED_BONUS', streakBonus: true, firstCorrectBonus: true };
        }
        const body = { sessionId, commandId: crypto.randomUUID(), ...data };
        pending.set(++id, { start: Date.now(), commandId: body.commandId });
        socket.send('42' + id + JSON.stringify(['command:' + name, body]));
      }
      function reject() { failed = true; socket.close(); }
      socket.on('error', reject);
      socket.setTimeout(() => { expired = true; socket.close(); }, 60000);
      socket.on('message', frame => {
        const now = Date.now();
        if (frame === '2') return socket.send('3');
        if (frame.startsWith('0')) return socket.send('40' + JSON.stringify({ token: tokens[index], sessionId }));
        if (frame.startsWith('40')) {
          if (teacher) socket.setTimeout(() => send('start_round'), 3000);
          return;
        }
        if (frame.startsWith('43')) {
          const pos = frame.indexOf('[');
          const key = Number(frame.slice(2, pos));
          const sample = pending.get(key);
          const [result] = JSON.parse(frame.slice(pos));
          if (!sample || !result.ok || (teacher ? result.commandId !== sample.commandId : 'commandId' in result) ||
              !Number.isFinite(result.queueMs) || !Number.isFinite(result.validationMs)) return reject();
          pending.delete(key);
          validation.add(result.validationMs);
          queue.add(result.queueMs);
          ack.add(now - sample.start);
          commands.add(1);
          return;
        }
        if (!frame.startsWith('42')) return reject();
        const [event, data] = JSON.parse(frame.slice(2));
        if (data.sessionId !== sessionId || !Number.isFinite(data.emittedAt) || now < data.emittedAt) return reject();
        propagation.add(now - data.emittedAt);
        deliveries.add(1);
        const { roundNumber } = data;
        if (event === 'event:round_started' && !teacher) {
          send('submit_answer', { roundNumber, ...(data.answerMode === 'MULTIPLE' ? { answerIds: ['A'] } : { answerId: 'A' }) });
        } else if (event === 'event:answer_progress' && teacher && data.received === teams) {
          send('end_round', { roundNumber, final: roundNumber === rounds });
        } else if (event === 'event:round_ended' && teacher && roundNumber < rounds) {
          send('start_round');
        } else if (event === 'event:session_finished') {
          completed = pending.size === 0;
          socket.close();
        }
      });
    });
  } finally {
    errors.add(failed || !completed);
    timeouts.add(expired);
  }
}
