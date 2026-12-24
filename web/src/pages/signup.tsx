import Link from "next/link";
import { useRouter } from "next/router";
import { useRef, useState, type FormEvent } from "react";
import { AuthLayout } from "@/components/AuthLayout";
import { Button } from "@/components/Button";
import { Check, Field } from "@/components/Field";
import { Status } from "@/components/Status";
import { explain, withProof } from "@/lib/api";
import { signIn } from "@/lib/auth";
import { useStatus } from "@/lib/useStatus";

export default function Signup() {
  const router = useRouter();
  const status = useStatus();
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [accepted, setAccepted] = useState(false);
  // One request ID per set of details, so a retry after a lost reply cannot create a second account.
  const attempt = useRef<{ fingerprint: string; id: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const displayName = String(form.get("displayName") ?? "").trim();
    const username = String(form.get("username") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const confirm = String(form.get("confirm") ?? "");
    if (!displayName || !/^[A-Za-z0-9_]{3,32}$/.test(username)) {
      status.say("Please enter a display name and a username of 3–32 letters, numbers or underscores.");
      return;
    }
    if (password !== confirm) {
      status.say("The two passwords do not match.");
      return;
    }
    if (!accepted) {
      status.say("Please confirm that you understand this is a simulation.");
      return;
    }
    const fingerprint = username.toLowerCase() + "\n" + displayName;
    if (!attempt.current || attempt.current.fingerprint !== fingerprint) {
      attempt.current = { fingerprint, id: crypto.randomUUID() };
    }
    setBusy(true);
    status.say("Creating your account…", "info");
    try {
      let result;
      try {
        result = await withProof<{ status: string }>("registrations", {
          requestId: attempt.current.id,
          username,
          displayName,
          password,
          simulationAccepted: true,
        });
      } catch {
        result = null;
      }
      if (!result || result.status !== 202) {
        if ((result?.data as { code?: string } | null)?.code === "PASSWORD_REJECTED") attempt.current = null;
        status.say(explain(result, "We could not create your account. Please try again."));
        return;
      }
      const outcome = await signIn(
        username,
        password,
        "We could not sign you in with those details. If that username was already taken, go back and choose another.",
      );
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
    <AuthLayout
      title="Create account"
      heading="Create your account"
      intro={<p className="m-0">Choose a display name and a unique password. Use sample details here.</p>}
    >
      <form method="post" onSubmit={submit} noValidate className="grid gap-5">
        <Field label="Display name" name="displayName" autoComplete="nickname" maxLength={60} required hint="Shown in your wallet, for example Tony." />
        <Field
          label="Username"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={32}
          required
          hint="3–32 letters, numbers or underscores."
        />
        <Field
          label="Password"
          name="password"
          type={show ? "text" : "password"}
          autoComplete="new-password"
          maxLength={128}
          required
          hint="At least 15 characters. A few unrelated words work well."
        />
        <Field label="Confirm password" name="confirm" type={show ? "text" : "password"} autoComplete="new-password" maxLength={128} required />
        <div className="grid">
          <Check id="show-passwords" label="Show passwords" checked={show} onChange={setShow} />
          <Check
            id="accept"
            checked={accepted}
            onChange={setAccepted}
            label="I understand ZubeKobo is a banking simulation. Balances are fictional and no real money moves."
          />
        </div>
        <Status ref={status.ref} message={status.message} tone={status.tone} />
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Creating your account…" : "Create account"}
        </Button>
        <p className="m-0 text-center text-[15px] text-muted">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-ink underline underline-offset-4">
            Sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
