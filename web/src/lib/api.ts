// Calls the existing customer API on the same origin. Java decides everything: this file never
// computes a balance, a limit or an outcome. Session tokens stay in HttpOnly cookies; only the
// session-bound CSRF proof from /me is held in memory, exactly as the current pages do.
import type { components, paths } from "./openapi";

type Schemas = components["schemas"];
export type Me = Schemas["CustomerSelf"];
export type Limits = Schemas["Limits"];
export type Goals = Schemas["Goals"];
export type Goal = Goals["goals"][number];
export type Loans = Schemas["Loans"];
export type Loan = Schemas["Loan"];
export type Inbox = Schemas["Inbox"];
export type Problem = Schemas["Problem"];
export type TransferReview = Schemas["TransferReview"];
export type Bill = Schemas["BillReceipt"];
export type BillReview =
  paths["/customer/bill-intents"]["post"]["responses"]["201"]["content"]["application/json"];
export type Meters =
  paths["/customer/billers"]["get"]["responses"]["200"]["content"]["application/json"];
export type LoanQuote = Schemas["LoanQuote"];
export type Verification = Schemas["Verification"];
export type Fixture = Verification["fixtures"][number];
export type VerifyHistory =
  paths["/customer/verification/history"]["get"]["responses"]["200"]["content"]["application/json"];
export type VerifyDecision =
  paths["/customer/verification-applications"]["post"]["responses"]["200"]["content"]["application/json"];
export type Receipt = Schemas["RegisteredReceipt"];
export type Recipients =
  paths["/customer/beneficiaries"]["get"]["responses"]["200"]["content"]["application/json"];
export type Recipient = Recipients["items"][number];
export type Payments =
  paths["/customer/payments"]["get"]["responses"]["200"]["content"]["application/json"];
export type Statement =
  paths["/customer/statement"]["get"]["responses"]["200"]["content"]["application/json"];
export type StatementLine = Statement["items"][number];
export type Hold = Schemas["Hold"];
export type Insights = Schemas["Insights"];

export type Result<T> = { status: number; data: T | null; retryAfter: string | null };

const BASE = "/api/v1/customer/";

type Options = { method?: "GET" | "POST"; body?: unknown; csrf?: string | null; key?: string };

/** One request. Throws only when the server cannot be reached at all. */
export async function call<T>(path: string, { method = "GET", body, csrf, key }: Options = {}): Promise<Result<T>> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (csrf) headers["X-CSRF-Token"] = csrf;
  if (key) headers["Idempotency-Key"] = key;
  const response = await fetch(BASE + path, {
    method,
    headers,
    credentials: "same-origin",
    cache: "no-store",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data: T | null = null;
  if (response.status !== 204) {
    try {
      data = (await response.json()) as T;
    } catch {
      data = null;
    }
  }
  return { status: response.status, data, retryAfter: response.headers.get("Retry-After") };
}

/** Sign-in and sign-up each need a fresh one-use proof tied to a short-lived cookie. */
export async function withProof<T>(path: "login" | "registrations", body: unknown): Promise<Result<T>> {
  const issued = await call<Schemas["CustomerPreAuth"]>("preauth", { method: "POST" });
  if (issued.status !== 201 || !issued.data) return issued as unknown as Result<T>;
  return call<T>(path, { method: "POST", body, csrf: issued.data.csrfToken });
}

const reasons: Record<string, string> = {
  TOO_SHORT: "Your password needs at least 15 characters.",
  TOO_LONG: "Your password is too long. Use 128 characters or fewer.",
  CONTAINS_NAME: "Your password must not contain your username, display name or ZubeKobo.",
  COMMON: "That password is too common. Try a few unrelated words together.",
  TOO_SIMPLE: "That password is too simple. Avoid repeated characters and sequences like 12345.",
};

function minutes(seconds: string | number | null | undefined): string {
  const value = Math.max(1, Math.ceil(Number(seconds ?? 60) / 60));
  return value + (value === 1 ? " minute" : " minutes");
}

/** Plain words for a failed reply. The same wording as the current pages. */
export function explain(result: Result<unknown> | null, fallback: string): string {
  if (!result) return "We could not reach ZubeKobo. Check that the local server is running and try again.";
  const problem = result.data as Partial<Problem> | null;
  if (result.status === 429) return "Too many attempts. Please wait " + minutes(result.retryAfter) + " and try again.";
  if (result.status === 503) return "ZubeKobo is busy right now. Please try again in a moment.";
  if (problem?.code === "PASSWORD_REJECTED") return reasons[problem.reason ?? ""] ?? "Please choose a stronger password.";
  if (problem?.code === "INVALID_INPUT")
    return "Please check your details. Usernames use 3–32 letters, numbers or underscores, and you must accept the simulation notice.";
  if (result.status === 403) return "This page has expired. Please try again.";
  return fallback;
}
