// M6 / T10 (N03 as written): the demo's internal transfer under load. Each virtual user opens its own demo
// session (Ada and Emeka, synthetic) and moves ₦1 from Ada to Emeka (the demo's supported direction) with a
// unique Idempotency-Key, pausing THINK
// seconds (default 1). 30 s warm-up, then 20 users for 5 minutes; p95 under 750 ms, under 1% unexpected errors.
// Run against a local core (any database: the demo keeps its own short-lived tables).
//   k6 run -e THINK=1 scripts/perf/demo-transfers.js
import http from 'k6/http';
import { sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const origin = 'http://127.0.0.1:8080';
const think = Number(__ENV.THINK === undefined ? 1 : __ENV.THINK);
const transferMs = new Trend('demo_transfer_ms', true);
const unexpected = new Rate('demo_unexpected');

export const options = {
  noCookiesReset: true,  // k6 empties cookie jars every iteration by default; the demo session lives in its cookie
  scenarios: {
    warmup: { executor: 'constant-vus', vus: 20, duration: '30s', tags: { phase: 'warmup' } },
    measure: { executor: 'constant-vus', vus: 20, duration: '5m', startTime: '30s', tags: { phase: 'measure' } },
  },
  thresholds: {
    'demo_transfer_ms{phase:measure}': ['p(95)<750'],
    'demo_unexpected{phase:measure}': ['rate<0.01'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

function uuid() {
  const h = [...Array(32)].map(() => Math.floor(Math.random() * 16).toString(16));
  h[12] = '4';
  h[16] = ((parseInt(h[16], 16) & 3) | 8).toString(16);
  return `${h.slice(0, 8).join('')}-${h.slice(8, 12).join('')}-${h.slice(12, 16).join('')}-${h.slice(16, 20).join('')}-${h.slice(20).join('')}`;
}

let session = null;  // one demo session per virtual user (k6 keeps its cookie)

export default function () {
  if (session === null) {
    const issued = http.post(origin + '/api/v1/sessions', null, { headers: { Origin: origin }, tags: { name: 'session' } });
    if (issued.status !== 201) { unexpected.add(true); sleep(1); return; }
    const accounts = issued.json('accounts');
    session = { csrf: issued.json('csrfToken'), ada: accounts.find(a => a.owner === 'Ada').id, emeka: accounts.find(a => a.owner === 'Emeka').id };
  }
  const started = Date.now();
  const r = http.post(origin + '/api/v1/transfers',
    JSON.stringify({ sourceId: session.ada, targetId: session.emeka, amountKobo: 100, currency: 'NGN', kind: 'INTERNAL' }),
    { headers: { Origin: origin, 'X-CSRF-Token': session.csrf, 'Content-Type': 'application/json', 'Idempotency-Key': uuid() },
      tags: { name: 'transfer' } });
  transferMs.add(Date.now() - started);
  unexpected.add(r.status !== 201);
  if (think > 0) sleep(think);
}
