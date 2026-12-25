// The native client for the Java app routes (/api/v1/app, contracts/openapi.yaml 1.15.0): M8.3 sign-in and
// reads, M8.4 transfers and bills.
// The access token (15 minutes) lives only in memory; the refresh token (30 days, single use) is kept in
// the phone's secure storage so the app can resume. Refreshes are serialized: two at once would present
// the same refresh token twice, which the server treats as theft and ends the device.

import type { components } from "../api/openapi.d.ts";
import type { AuthClient, AuthError, AuthResult, AuthSession, PasswordReason } from "./types.ts";

export type AppSession = components["schemas"]["AppSession"];
export type AppSelf = components["schemas"]["AppSelf"];
export type Limits = components["schemas"]["Limits"];
export type StatementPage = components["schemas"]["StatementPage"];
export type Goals = components["schemas"]["Goals"];
export type Insights = components["schemas"]["Insights"];

// Every app route (contracts/openapi.yaml, the /app paths). A path always starts with "/"; query strings go
// through queryString so values are encoded.
export type AppReadPath = `/${string}`;
export type AppWritePath = `/${string}`;

/** The status and parsed body of a write. Status 0: no answer arrived (offline, timed out or cut off). */
export type Answer = { status: number; body: unknown };

/** "?a=1&b=2" from defined values only, each encoded. */
export function queryString(query: Record<string, string | undefined> = {}): string {
  const parts = Object.entries(query)
    .filter((entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

export interface TokenStore {
  get(): Promise<string | null>;
  set(refreshToken: string): Promise<void>;
  clear(): Promise<void>;
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Thrown by authorized reads when the session has ended and the customer must sign in again. */
export class SessionEnded extends Error {
  constructor() {
    super("Session ended");
  }
}

export type NativeAuth = AuthClient & {
  /** Resume from a stored refresh token, or null if there is none or it has ended. */
  restore(): Promise<AuthSession | null>;
  /** An authorized GET of an app route, refreshing once if the access token has expired. */
  get<T>(path: AppReadPath, query?: Record<string, string | undefined>): Promise<T>;
  /** Signs another of the customer's phones out. False when it is not theirs or already ended. */
  revokeDevice(id: string): Promise<boolean>;
  /**
   * M8.4: an authorized JSON POST (no body when body is undefined). Never throws for an HTTP answer or a lost connection (status 0), only
   * SessionEnded. A confirmation sends its Idempotency-Key; a retry must send the same key.
   */
  post(path: AppWritePath, body: unknown, options?: { key?: string; timeoutMs?: number }): Promise<Answer>;
};

async function problem(response: Response): Promise<AuthError> {
  let body: { code?: string; reason?: string; retryAfterSeconds?: number } = {};
  try {
    body = (await response.json()) as typeof body;
  } catch {
    // An empty or non-JSON body still maps by status.
  }
  switch (response.status) {
    case 401:
      return { kind: "credentials" };
    case 429: {
      const header = Number(response.headers.get("Retry-After"));
      return { kind: "limited", retryAfterSeconds: body.retryAfterSeconds ?? (Number.isFinite(header) && header > 0 ? header : 60) };
    }
    case 422:
      return body.code === "PASSWORD_REJECTED" && body.reason
        ? { kind: "password", reason: body.reason as PasswordReason }
        : { kind: "invalid" };
    case 400:
      return { kind: "invalid" };
    default:
      return { kind: "unavailable" };
  }
}

export function createNativeAuth({ base, fetch, store, deviceName, newId }: {
  base: string;
  fetch: Fetch;
  store: TokenStore;
  deviceName: string;
  /** A random version 4 UUID, for a registration's requestId (M8.5). */
  newId?: () => string;
}): NativeAuth {
  let access: string | null = null;
  let refreshing: Promise<boolean> | null = null;

  const url = (path: string) => `${base}/api/v1/app${path}`;
  const json = (body: unknown): RequestInit => ({
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });

  async function keep(issued: AppSession): Promise<void> {
    access = issued.accessToken;
    await store.set(issued.refreshToken);
  }

  async function forget(): Promise<void> {
    access = null;
    await store.clear();
  }

  /** One refresh at a time; every caller waits for the same answer. */
  function refresh(): Promise<boolean> {
    refreshing ??= (async () => {
      try {
        const token = await store.get();
        if (!token) return false;
        const response = await fetch(url("/sessions/refresh"), json({ refreshToken: token }));
        if (response.status === 200) {
          await keep((await response.json()) as AppSession);
          return true;
        }
        if (response.status === 401) await forget();
        return false;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  async function authorized(path: string, init: RequestInit = {}): Promise<Response> {
    const send = () => fetch(url(path), { ...init, headers: { ...(init.headers ?? {}), Accept: "application/json", Authorization: `Bearer ${access}` } });
    if (!access && !(await refresh())) throw new SessionEnded();
    let response = await send();
    if (response.status === 401) {
      if (!(await refresh())) throw new SessionEnded();
      response = await send();
      if (response.status === 401) {
        await forget();
        throw new SessionEnded();
      }
    }
    return response;
  }

  async function get<T>(path: AppReadPath, query?: Record<string, string | undefined>): Promise<T> {
    const response = await authorized(path + queryString(query));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()) as T;
  }

  async function sessionFromSelf(): Promise<AuthSession> {
    const self = await get<AppSelf>("/me");
    return { mode: "native", username: self.username, displayName: self.displayName };
  }

  const client: NativeAuth = {
    mode: "native",
    canRegister: newId !== undefined,
    // M8.5: the same registration as the web (fields, screening, budget, generic answer), then sign-in.
    async register(input): Promise<AuthResult> {
      if (!newId) return { ok: false, error: { kind: "unavailable" } };
      let response: Response;
      try {
        response = await fetch(url("/registrations"), json({ requestId: newId(), ...input }));
      } catch {
        return { ok: false, error: { kind: "offline" } };
      }
      if (response.status !== 202) return { ok: false, error: await problem(response) };
      return client.signIn({ username: input.username, password: input.password });
    },
    async signIn(input): Promise<AuthResult> {
      let response: Response;
      try {
        response = await fetch(url("/sessions"), json({ username: input.username, password: input.password, deviceName }));
      } catch {
        return { ok: false, error: { kind: "offline" } };
      }
      if (response.status !== 201) return { ok: false, error: await problem(response) };
      try {
        await keep((await response.json()) as AppSession);
        return { ok: true, session: await sessionFromSelf() };
      } catch {
        await forget();
        return { ok: false, error: { kind: "unavailable" } };
      }
    },
    async signOut() {
      const token = access;
      await forget();
      if (!token) return;
      try {
        await fetch(url("/sessions/logout"), { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      } catch {
        // Signed out on the phone either way; the server session ends within 15 minutes.
      }
    },
    async restore() {
      try {
        return (await refresh()) ? await sessionFromSelf() : null;
      } catch {
        return null;
      }
    },
    get,
    async post(path, body, options = {}) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 30_000);
      try {
        // undefined: no body at all (routes such as freeze or read-all refuse one).
        const headers: Record<string, string> = body === undefined ? {} : { "Content-Type": "application/json" };
        if (options.key) headers["Idempotency-Key"] = options.key;
        const init: RequestInit = { method: "POST", headers, signal: controller.signal };
        if (body !== undefined) init.body = JSON.stringify(body);
        const response = await authorized(path, init);
        let parsed: unknown = null;
        try {
          parsed = await response.json();
        } catch {
          // An empty body is still a definite answer by its status.
        }
        return { status: response.status, body: parsed };
      } catch (error) {
        if (error instanceof SessionEnded) throw error;
        return { status: 0, body: null };
      } finally {
        clearTimeout(timer);
      }
    },
    async revokeDevice(id) {
      const response = await authorized(`/devices/${encodeURIComponent(id)}/revoke`, { method: "POST" });
      return response.status === 200;
    },
  };
  return client;
}

/** "Android phone (SM-N976B)", trimmed to what the server accepts (letters, digits, spaces and a little punctuation). */
export function deviceLabel(system: string, model: string | undefined): string {
  const cleaned = `${system} phone${model ? ` (${model})` : ""}`.replace(/[^\p{L}\p{N} .,'’()_-]/gu, " ").replace(/\s+/g, " ").trim();
  return cleaned.slice(0, 40).trim() || "Phone";
}
