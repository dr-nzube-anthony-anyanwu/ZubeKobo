import assert from "node:assert/strict";
import { test } from "node:test";

import { apiBase } from "../api/config.ts";
import { createNativeAuth, deviceLabel, queryString, SessionEnded, type TokenStore } from "./native.ts";

const TOKEN = (c: string) => c.repeat(43);
const issued = (n: number) => ({
  accessToken: TOKEN(String.fromCharCode(97 + n)),
  accessExpiresAt: "2026-12-25T10:15:00Z",
  refreshToken: TOKEN(String.fromCharCode(65 + n)),
  refreshExpiresAt: "2027-01-24T10:00:00Z",
  deviceId: "00000000-0000-4000-8000-000000000001",
});
const self = { displayName: "Tolu", username: "tolu_demo", wallet: { reference: "ZK-" + "0".repeat(32), accountNumber: "0418275193", currency: "NGN", postedKobo: 10_000_000, availableKobo: 10_000_000 } };

function memoryStore(initial: string | null = null): TokenStore & { value: string | null } {
  const s = {
    value: initial,
    async get() { return s.value; },
    async set(v: string) { s.value = v; },
    async clear() { s.value = null; },
  };
  return s;
}

type Call = { url: string; init?: RequestInit };
function server(handler: (path: string, init: RequestInit | undefined, calls: Call[]) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetch = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return handler(url.replace("http://127.0.0.1:8080/api/v1/app", ""), init, calls);
  };
  return { calls, fetch };
}
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
const auth = (init?: RequestInit) => (init?.headers as Record<string, string> | undefined)?.Authorization;

test("only a loopback address switches the app to connected mode", () => {
  assert.equal(apiBase("http://127.0.0.1:8080"), "http://127.0.0.1:8080");
  assert.equal(apiBase(" http://localhost:8080 "), "http://localhost:8080");
  for (const bad of [undefined, "", "http://192.168.1.189:8080", "https://example.com", "http://127.0.0.1:8080/", "http://127.0.0.1"]) {
    assert.equal(apiBase(bad), null, String(bad));
  }
});

test("device labels fit the server's rule", () => {
  assert.equal(deviceLabel("Android", "SM-N976B"), "Android phone (SM-N976B)");
  assert.equal(deviceLabel("Android", undefined), "Android phone");
  assert.equal(deviceLabel("Android", "<x>\u0000" + "y".repeat(60)).length <= 40, true);
  assert.match(deviceLabel("Android", "Galaxy·Note"), /^[\p{L}\p{N} .,'’()_-]+$/u);
});

test("sign-in keeps the access token in memory and only the refresh token in storage", async () => {
  const store = memoryStore();
  const api = server((path, init) => {
    if (path === "/sessions") {
      const body = JSON.parse(String(init?.body));
      assert.deepEqual(Object.keys(body).sort(), ["deviceName", "password", "username"]);
      assert.equal(body.deviceName, "Android phone (SM-N976B)");
      return json(201, issued(0));
    }
    if (path === "/me") {
      assert.equal(auth(init), `Bearer ${issued(0).accessToken}`);
      return json(200, self);
    }
    throw new Error(path);
  });
  const client = createNativeAuth({ base: "http://127.0.0.1:8080", fetch: api.fetch, store, deviceName: "Android phone (SM-N976B)" });
  const result = await client.signIn({ username: "tolu_demo", password: "river lantern pepper" });
  assert.deepEqual(result, { ok: true, session: { mode: "native", username: "tolu_demo", displayName: "Tolu" } });
  assert.equal(store.value, issued(0).refreshToken);
  assert.ok(!JSON.stringify(result).includes("river lantern pepper"));
  assert.equal(client.canRegister, false);
});

test("sign-in errors map to the same messages as the web", async () => {
  const cases: [Response | Error, string][] = [
    [json(401, { code: "LOGIN_FAILED" }), "credentials"],
    [json(429, { code: "RATE_LIMITED", retryAfterSeconds: 540 }, { "Retry-After": "540" }), "limited"],
    [json(503, { code: "UNAVAILABLE" }), "unavailable"],
    [json(422, { code: "INVALID_INPUT" }), "invalid"],
    [new Error("network down"), "offline"],
  ];
  for (const [reply, kind] of cases) {
    const store = memoryStore();
    const client = createNativeAuth({
      base: "http://127.0.0.1:8080",
      fetch: async () => { if (reply instanceof Error) throw reply; return reply.clone(); },
      store,
      deviceName: "Phone",
    });
    const r = await client.signIn({ username: "tolu", password: "x" });
    assert.equal(r.ok ? "ok" : r.error.kind, kind);
    if (!r.ok && r.error.kind === "limited") assert.equal(r.error.retryAfterSeconds, 540);
    assert.equal(store.value, null);
  }
});

test("an expired access token is refreshed once and the read is retried", async () => {
  const store = memoryStore(issued(0).refreshToken);
  let refreshes = 0;
  const api = server((path, init) => {
    if (path === "/sessions/refresh") {
      refreshes += 1;
      assert.equal(JSON.parse(String(init?.body)).refreshToken, issued(0).refreshToken);
      return json(200, issued(1));
    }
    if (path === "/me") return auth(init) === `Bearer ${issued(1).accessToken}` ? json(200, self) : json(401, { code: "UNAUTHENTICATED" });
    throw new Error(path);
  });
  const client = createNativeAuth({ base: "http://127.0.0.1:8080", fetch: api.fetch, store, deviceName: "Phone" });
  const session = await client.restore();
  assert.deepEqual(session, { mode: "native", username: "tolu_demo", displayName: "Tolu" });
  assert.equal(refreshes, 1);
  assert.equal(store.value, issued(1).refreshToken, "the used refresh token is replaced");
});

test("parallel reads share one refresh, so a refresh token is never presented twice", async () => {
  const store = memoryStore(issued(0).refreshToken);
  let refreshes = 0;
  const api = server(async (path, init) => {
    if (path === "/sessions/refresh") {
      refreshes += 1;
      await new Promise((r) => setTimeout(r, 20));
      return json(200, issued(1));
    }
    return auth(init) === `Bearer ${issued(1).accessToken}` ? json(200, path === "/me" ? self : { items: [] }) : json(401, {});
  });
  const client = createNativeAuth({ base: "http://127.0.0.1:8080", fetch: api.fetch, store, deviceName: "Phone" });
  await Promise.all([client.get("/me"), client.get("/limits"), client.get("/devices")]);
  assert.equal(refreshes, 1);
});

test("an ended session clears storage and asks the customer to sign in again", async () => {
  const store = memoryStore(issued(0).refreshToken);
  const api = server((path) => (path === "/sessions/refresh" ? json(401, { code: "UNAUTHENTICATED" }) : json(401, {})));
  const client = createNativeAuth({ base: "http://127.0.0.1:8080", fetch: api.fetch, store, deviceName: "Phone" });
  await assert.rejects(client.get("/me"), SessionEnded);
  assert.equal(store.value, null);
  assert.equal(await client.restore(), null);
});

test("sign-out forgets the tokens and tells the server", async () => {
  const store = memoryStore();
  const api = server((path) => (path === "/sessions" ? json(201, issued(0)) : path === "/me" ? json(200, self) : new Response(null, { status: 204 })));
  const client = createNativeAuth({ base: "http://127.0.0.1:8080", fetch: api.fetch, store, deviceName: "Phone" });
  await client.signIn({ username: "tolu_demo", password: "x" });
  await client.signOut({ mode: "native", username: "tolu_demo", displayName: "Tolu" });
  assert.equal(store.value, null);
  const last = api.calls.at(-1);
  assert.equal(last?.url, "http://127.0.0.1:8080/api/v1/app/sessions/logout");
  assert.equal(auth(last?.init), `Bearer ${issued(0).accessToken}`);
});

test("query strings include only given values, encoded", () => {
  assert.equal(queryString(), "");
  assert.equal(queryString({ cursor: undefined, limit: "20" }), "?limit=20");
  assert.equal(queryString({ month: "2026-12", group: "SAVINGS" }), "?month=2026-12&group=SAVINGS");
  assert.equal(queryString({ cursor: "a b&c=d" }), "?cursor=a%20b%26c%3Dd");
});

test("reads send their query to the app route", async () => {
  const store = memoryStore(issued(0).refreshToken);
  const api = server((path, init) => {
    if (path === "/sessions/refresh") return json(200, issued(1));
    assert.equal(auth(init), `Bearer ${issued(1).accessToken}`);
    return json(200, { path });
  });
  const client = createNativeAuth({ base: "http://127.0.0.1:8080", fetch: api.fetch, store, deviceName: "Phone" });
  assert.deepEqual(await client.get("/statement", { cursor: "abc", limit: "20" }), { path: "/statement?cursor=abc&limit=20" });
  assert.deepEqual(await client.get("/insights", { month: "2026-11" }), { path: "/insights?month=2026-11" });
});

test("M8.4: a confirmation carries the bearer token, its key and the PIN, and a lost reply is status 0", async () => {
  const store = memoryStore(TOKEN("R"));
  let confirms = 0;
  const api = server((path, init) => {
    if (path === "/sessions/refresh") return json(200, issued(confirms));
    if (path === "/transfer-intents/00000000-0000-4000-8000-0000000000aa/confirm") {
      confirms++;
      const headers = init?.headers as Record<string, string>;
      assert.equal(headers["Idempotency-Key"], "00000000-0000-4000-8000-0000000000bb");
      assert.equal(headers["Content-Type"], "application/json");
      assert.deepEqual(JSON.parse(String(init?.body)), { pin: "284716" });
      assert.equal(headers.Cookie, undefined);
      // The first answer is lost; the second, with the same key, arrives.
      if (confirms === 1) throw new TypeError("Network request failed");
      return json(201, { id: "p1", state: "POSTED" });
    }
    return json(404, {});
  });
  const client = createNativeAuth({ base: "http://127.0.0.1:8080", fetch: api.fetch, store, deviceName: "Phone" });
  const path = "/transfer-intents/00000000-0000-4000-8000-0000000000aa/confirm" as const;
  const options = { key: "00000000-0000-4000-8000-0000000000bb" };
  assert.deepEqual(await client.post(path, { pin: "284716" }, options), { status: 0, body: null });
  assert.deepEqual(await client.post(path, { pin: "284716" }, options), { status: 201, body: { id: "p1", state: "POSTED" } });
  assert.equal(confirms, 2);
});

test("M8.4: an expired access token is renewed once and the same request is sent again; an ended session throws", async () => {
  const store = memoryStore(TOKEN("R"));
  let refreshes = 0;
  const keys: string[] = [];
  const api = server((path, init) => {
    if (path === "/sessions/refresh") {
      refreshes++;
      return refreshes <= 2 ? json(200, issued(refreshes)) : json(401, { code: "UNAUTHENTICATED" });
    }
    keys.push((init?.headers as Record<string, string>)["Idempotency-Key"] ?? "");
    // The first access token has expired; the renewed one works.
    return auth(init) === `Bearer ${issued(1).accessToken}` ? json(401, {}) : json(202, { state: "PENDING" });
  });
  const client = createNativeAuth({ base: "http://127.0.0.1:8080", fetch: api.fetch, store, deviceName: "Phone" });
  const answer = await client.post("/bill-intents/x/confirm", { pin: "284716" }, { key: "k1" });
  assert.equal(answer.status, 202);
  assert.deepEqual(keys, ["k1", "k1"]);

  const ended = server((path) => (path === "/sessions/refresh" ? json(401, {}) : json(401, {})));
  const gone = createNativeAuth({ base: "http://127.0.0.1:8080", fetch: ended.fetch, store: memoryStore(TOKEN("Q")), deviceName: "Phone" });
  await assert.rejects(gone.post("/transfer-intents", { amountKobo: 1 }), SessionEnded);
});

test("M8.4: a request that never answers times out as status 0", async () => {
  const api = server((path, init) => {
    if (path === "/sessions/refresh") return json(200, issued(0));
    return new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
  });
  const client = createNativeAuth({ base: "http://127.0.0.1:8080", fetch: api.fetch, store: memoryStore(TOKEN("R")), deviceName: "Phone" });
  assert.deepEqual(await client.post("/transfer-intents", { amountKobo: 1 }, { timeoutMs: 20 }), { status: 0, body: null });
});
