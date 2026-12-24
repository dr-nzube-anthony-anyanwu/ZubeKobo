// M6 / T10 load fixtures: creates fictional customers on a THROWAWAY database through the real customer
// API (sign-up, sign-in, password check, PIN, Tier 1 sample), pairs them, and writes their session cookies
// to a file k6 reads. Never run against your own database. Clears the throwaway database's sign-up and
// sign-in throttles between accounts with the docker container named in PERF_DB (the Java tests do the same).
//   node scripts/perf/fixtures.cjs <count> <out.json>
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');

const origin = 'http://127.0.0.1:8080';
const base = origin + '/api/v1/customer/';
const PIN = '284716';
const count = Number(process.argv[2] || 40);
const out = process.argv[3] || 'build/perf/users.json';
const container = process.env.PERF_DB;
if (!container || !container.includes('throwaway')) throw new Error('Set PERF_DB to the throwaway database container name');

const cookie = (res, name) => res.headers.getSetCookie().find(c => c.startsWith(name + '='))?.split(';')[0];
function clearThrottles() {
  execFileSync('docker', ['exec', container, 'psql', '-q', '-U', 'postgres', '-d', 'zubekobo', '-c',
    'DELETE FROM throttle.signup_slot; DELETE FROM throttle.slot;']);
}
async function withProof(path, body) {
  const issued = await fetch(base + 'preauth', {method: 'POST', headers: {Origin: origin}});
  const proof = (await issued.json()).csrfToken;
  return fetch(base + path, {method: 'POST', headers: {Origin: origin, Cookie: cookie(issued, 'zk-preauth'),
    'X-CSRF-Token': proof, 'Content-Type': 'application/json'}, body: JSON.stringify(body)});
}
async function post(session, path, body) {
  const r = await fetch(base + path, {method: 'POST', headers: {Origin: origin, Cookie: session.cookie,
    'X-CSRF-Token': session.csrf, 'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  if (!r.ok) throw new Error(`${path} answered ${r.status}`);
  return r;
}

async function customer(i) {
  const username = `perf_${i}_${crypto.randomBytes(2).toString('hex')}`;
  const password = 'mango ferry lantern ' + crypto.randomBytes(4).toString('hex');
  clearThrottles();
  const reg = await withProof('registrations', {requestId: crypto.randomUUID(), username, displayName: `Load Test ${i}`,
    password, simulationAccepted: true});
  if (reg.status !== 202) throw new Error('registration answered ' + reg.status);
  clearThrottles();
  const login = await withProof('login', {username, password});
  if (login.status !== 200) throw new Error('login answered ' + login.status);
  const session = {cookie: cookie(login, 'zk_customer'), csrf: (await login.json()).csrfToken};
  await post(session, 'security/reauth', {password});
  await post(session, 'security/pin', {pin: PIN});
  await post(session, 'verification-applications', {requestId: crypto.randomUUID(), targetTier: 'TIER_1', fixture: 'DEMO-ID-01'});
  const me = await (await fetch(base + 'me', {headers: {Cookie: session.cookie}})).json();
  return {...session, reference: me.wallet.reference};
}

(async () => {
  const users = [];
  for (let i = 0; i < count; i++) users.push(await customer(i));
  // Pairs: 0 pays 1, 1 pays 0, 2 pays 3 ... Each customer has its own recipient (never a new one after the first).
  const senders = users.map((u, i) => ({cookie: u.cookie, csrf: u.csrf, to: users[i ^ 1].reference}));
  fs.mkdirSync(require('node:path').dirname(out), {recursive: true});
  fs.writeFileSync(out, JSON.stringify(senders));
  console.log(`${users.length} fictional customers with PIN and Tier 1 written to ${out}`);
})().catch(e => { console.error(e.message); process.exit(1); });
