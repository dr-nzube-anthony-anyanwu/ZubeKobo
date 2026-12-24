import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useState, type FormEvent } from "react";
import { AuthLayout } from "@/components/AuthLayout";
import { Button } from "@/components/Button";
import { Check, Field } from "@/components/Field";
import { Status } from "@/components/Status";
import { currentCustomer, signIn } from "@/lib/auth";
import { useStatus } from "@/lib/useStatus";

// Messages other screens can ask for with ?notice=… (no other values are shown).
const notices: Record<string, { text: string; tone: "ok" | "info" }> = {
  ended: { text: "Your session ended. Please sign in again.", tone: "info" },
  signedout: { text: "You have signed out. Your wallet is saved for next time.", tone: "ok" },
};

export default function Login() {
  const router = useRouter();
  const status = useStatus();
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const { say } = status;

  useEffect(() => {
    if (!router.isReady) return;
    const notice = notices[String(router.query.notice ?? "")];
    if (notice) say(notice.text, notice.tone);
    // Already signed in on this browser: go straight to the wallet.
    currentCustomer()
      .then(({ me }) => {
        if (me) router.replace("/dashboard");
      })
      .catch(() => undefined);
  }, [router, router.isReady, say]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const username = String(form.get("username") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (!username || !password) {
      status.say("Please enter your username and password.");
      return;
    }
    setBusy(true);
    try {
      const outcome = await signIn(username, password, "That username and password did not match. Please try again.");
      if (outcome.ok) {
        await router.replace("/dashboard");
        return;
      }
      status.say(outcome.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Sign in" heading="Welcome back" intro={<p className="m-0">Sign in to see your wallet, savings and activity.</p>}>
      <form method="post" onSubmit={submit} noValidate className="grid gap-5">
        <Field label="Username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={128} required />
        <Field label="Password" name="password" type={show ? "text" : "password"} autoComplete="current-password" maxLength={256} required />
        <Check id="show-password" label="Show password" checked={show} onChange={setShow} />
        <Status ref={status.ref} message={status.message} tone={status.tone} />
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Signing in…" : "Sign in"}
        </Button>
        <p className="m-0 text-center text-[15px] text-muted">
          New to ZubeKobo?{" "}
          <Link href="/signup" className="font-semibold text-ink underline underline-offset-4">
            Create an account
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
