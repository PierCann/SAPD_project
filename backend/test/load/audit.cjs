const { spawnSync } = require('node:child_process');
const result = spawnSync('docker', ['compose', 'logs', '--no-log-prefix', '--no-color', 'backend'],
  { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
if (result.status !== 0 || !result.stdout) throw new Error('Logs unavailable');
const logs = result.stdout;
for (const key of ['QA_PASSWORD', 'QA_SECRET', 'QA_DB']) {
  if (!process.env[key] || logs.includes(process.env[key])) throw new Error('Check ' + key);
}
if (/password|argon2|authorization|cookie|private-marker|JWT_SECRET|Bearer\s|eyJ[\w-]+\.|handshake|commandId|challengeId|catalogEntry|\b[a-z]{2,3}-\d{3}\b|postgres(?:ql)?:\/\//i.test(logs))
  throw new Error('Sensitive log marker');
const uuid = '[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}';
const stripped = logs.replace(new RegExp('/api/sessions/' + uuid + '/', 'gi'), '');
if (new RegExp(uuid, 'i').test(stripped)) throw new Error('Unexpected UUID');
for (const route of ['/auth/login', '/join', '/replay', '"statusCode":401']) {
  if (!logs.includes(route)) throw new Error('Missing coverage ' + route);
}
console.log('Audit OK', logs.trim().split('\n').length, 'lines');
