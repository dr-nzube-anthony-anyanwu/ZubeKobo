import { call, explain, withProof, type Me } from "./api";

export type Outcome = { ok: true } | { ok: false; message: string };

/** Signs in with a fresh one-use proof. Java sets the HttpOnly session cookie on success. */
export async function signIn(username: string, password: string, failure: string): Promise<Outcome> {
  let result;
  try {
    result = await withProof("login", { username, password });
  } catch {
    result = null;
  }
  if (result && result.status === 200) return { ok: true };
  return { ok: false, message: explain(result, failure) };
}

/** Who is signed in, or null. Throws only when the server cannot be reached. */
export async function currentCustomer(): Promise<{ status: number; me: Me | null }> {
  const result = await call<Me>("me");
  return { status: result.status, me: result.status === 200 ? result.data : null };
}
