import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import { createPracticeAuth, type PracticeOutcome } from "./practice.ts";
import { checkRegistration, checkSignIn, explainAuthError, minutes } from "./rules.ts";

const good = { displayName: "Tolu", username: "tolu_ok", password: "river lantern pepper", simulationAccepted: true as const };

test("registration checks mirror the server schema", () => {
  assert.deepEqual(checkRegistration(good), {});
  assert.deepEqual(checkRegistration({ ...good, username: "  Tolu_9  " }), {}, "the server trims usernames");
  assert.ok(checkRegistration({ ...good, username: "to" }).username);
  assert.ok(checkRegistration({ ...good, username: "tolu-ok" }).username);
  assert.ok(checkRegistration({ ...good, username: "a".repeat(33) }).username);
  assert.ok(checkRegistration({ ...good, displayName: "   " }).displayName);
  assert.ok(checkRegistration({ ...good, displayName: "x".repeat(61) }).displayName);
  assert.equal(checkRegistration({ ...good, password: "x".repeat(14) }).password, "Your password needs at least 15 characters.");
  assert.ok(checkRegistration({ ...good, password: "x".repeat(129) }).password);
  assert.ok(checkRegistration({ ...good, simulationAccepted: false }).simulationAccepted);
});

test("sign-in checks only that both fields are present and not oversized", () => {
  assert.deepEqual(checkSignIn({ username: "tolu", password: "x" }), {});
  assert.ok(checkSignIn({ username: "  ", password: "x" }).username);
  assert.ok(checkSignIn({ username: "tolu", password: "" }).password);
  assert.ok(checkSignIn({ username: "tolu", password: "x".repeat(257) }).password);
});

test("errors use the web app's wording", () => {
  assert.equal(explainAuthError({ kind: "credentials" }, "signIn"), "That username and password did not match. Please try again.");
  assert.equal(explainAuthError({ kind: "limited", retryAfterSeconds: 540 }, "signIn"), "Too many attempts. Please wait 9 minutes and try again.");
  assert.equal(explainAuthError({ kind: "password", reason: "COMMON" }, "register"), "That password is too common. Try a few unrelated words together.");
  assert.match(explainAuthError({ kind: "unavailable" }, "signIn"), /busy/);
  assert.match(explainAuthError({ kind: "offline" }, "register"), /could not reach/);
  assert.equal(minutes(1), "1 minute");
  assert.equal(minutes(61), "2 minutes");
});

// The practice client must never use the network.
let realFetch: typeof globalThis.fetch;
let calls = 0;
beforeEach(() => {
  realFetch = globalThis.fetch;
  calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    throw new Error("network used");
  }) as typeof globalThis.fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("practice sign-up signs in by display name and never calls the network", async () => {
  const auth = createPracticeAuth({ delayMs: 0 });
  const result = await auth.register(good);
  assert.deepEqual(result, { ok: true, session: { mode: "practice", username: "tolu_ok", displayName: "Tolu" } });
  const again = await auth.signIn({ username: " TOLU_OK ", password: "anything" });
  assert.deepEqual(again, { ok: true, session: { mode: "practice", username: "tolu_ok", displayName: "Tolu" } });
  await auth.signOut({ mode: "practice", username: "tolu_ok", displayName: "Tolu" });
  assert.equal(calls, 0);
});

test("practice results never contain the password", async () => {
  const auth = createPracticeAuth({ delayMs: 0 });
  const out = JSON.stringify([await auth.register(good), await auth.signIn({ username: "tolu_ok", password: good.password })]);
  assert.ok(!out.includes(good.password));
});

test("practice outcomes reproduce every error the real API can give", async () => {
  let chosen: PracticeOutcome = "success";
  const auth = createPracticeAuth({ delayMs: 0, outcome: () => chosen });
  const expectations: [PracticeOutcome, string, string][] = [
    ["credentials", "credentials", "credentials"],
    ["password", "password", "credentials"],
    ["limited", "limited", "limited"],
    ["unavailable", "unavailable", "unavailable"],
    ["offline", "offline", "offline"],
  ];
  for (const [outcome, onRegister, onSignIn] of expectations) {
    chosen = outcome;
    const r = await auth.register(good);
    const s = await auth.signIn({ username: "tolu_ok", password: "x" });
    assert.equal(r.ok ? "ok" : r.error.kind, onRegister, `register with ${outcome}`);
    assert.equal(s.ok ? "ok" : s.error.kind, onSignIn, `sign in with ${outcome}`);
  }
  assert.equal(calls, 0);
});

test("a malformed entry is refused before any outcome", async () => {
  const auth = createPracticeAuth({ delayMs: 0 });
  const r = await auth.register({ ...good, username: "x" });
  assert.deepEqual(r, { ok: false, error: { kind: "invalid" } });
});
