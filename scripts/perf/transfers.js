// M6 / T10 (N03a): registered transfers under load, on a THROWAWAY database with fixtures from fixtures.cjs.
// 30 s warm-up, then VUS virtual users (default 10) for 5 minutes. Every iteration is one complete transfer as a customer
// makes it: review (POST transfer-intents), then confirm with the PIN and a unique Idempotency-Key, which runs
// approval (Argon2id PIN check), Shield (risk facts, model score) and the ledger posting. Each user then
// pauses THINK seconds (default 1) like a person reading the receipt. Warm-up and measured users are
// different customers. Thresholds (N03a, decided 24 December 2026): p95 under TARGET_MS (default 1500 ms) and
// under 1% unexpected errors in the measured phase. For the 20-user stress figure use -e VUS=20.
//   k6 run -e USERS=build/perf/users.json scripts/perf/transfers.js
import http from 'k6/http';
import { sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const origin = 'http://127.0.0.1:8080';
const base = origin + '/api/v1/customer/';
const users = JSON.parse(open(__ENV.USERS || '../../build/perf/users.json'));
const think = Number(__ENV.THINK === undefined ? 1 : __ENV.THINK);
const target = Number(__ENV.TARGET_MS || 1500);

const transferMs = new Trend('transfer_ms', true);
const unexpected = new Rate('unexpected');

export const options = {
  scenarios: {
    warmup: { executor: 'constant-vus', vus: Number(__ENV.VUS || 10), duration: '30s', tags: { phase: 'warmup' } },
    measure: { executor: 'constant-vus', vus: Number(__ENV.VUS || 10), duration: '5m', startTime: '30s', tags: { phase: 'measure' } },
  },
  thresholds: {
    [`transfer_ms{phase:measure}`]: [`p(95)<${target}`],
    'unexpected{phase:measure}': ['rate<0.01'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

function uuid() {
  const h = [...Array(32)].map(() => Math.floor(Math.random() * 16).toString(16));
  h[12] = '4';
  h[16] = ((parseInt(h[16], 16) & 3) | 8).toString(16);
  return `${h.slice(0, 8).join('')}-${h.slice(8, 12).join('')}-${h.slice(12, 16).join('')}-${h.slice(16, 20).join('')}-${h.slice(20).join('')}`;
}

export default function () {
  const u = users[(__VU - 1) % users.length];  // warm-up and measured VUs get different customers (2 x VUS fixtures)
  const headers = { Origin: origin, Cookie: u.cookie, 'X-CSRF-Token': u.csrf, 'Content-Type': 'application/json' };
  const started = Date.now();
  const review = http.post(base + 'transfer-intents', JSON.stringify({ recipientReference: u.to, amountKobo: 1000 }),
    { headers, tags: { name: 'review' } });
  let ok = review.status === 201;
  if (ok) {
    const confirm = http.post(base + `transfer-intents/${review.json('intentId')}/confirm`, JSON.stringify({ pin: '284716' }),
      { headers: Object.assign({ 'Idempotency-Key': uuid() }, headers), tags: { name: 'confirm' } });
    ok = confirm.status === 201;
  }
  transferMs.add(Date.now() - started);
  unexpected.add(!ok);
  if (think > 0) sleep(think);
}
