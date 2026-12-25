import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import type { TextInput } from "react-native";

import { FormAlert } from "@/components/FormAlert";
import { OutcomePicker } from "@/components/OutcomePicker";
import { ConnectedNotice } from "@/components/ConnectedNotice";
import { PracticeNotice } from "@/components/PracticeNotice";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Screen } from "@/components/ui/Screen";
import { usePreview } from "@/fixtures/PreviewProvider";
import { useAuth } from "@/lib/auth/AuthProvider";
import { enterWallet } from "@/lib/auth/navigation";
import { checkSignIn, explainAuthError, hasErrors, type FieldErrors, type SignInDraft } from "@/lib/auth/rules";

type InputRef = ComponentRef<typeof TextInput>;

export function SignInScreen() {
  const { client, setSession } = useAuth();
  const { dispatch } = usePreview();
  const params = useLocalSearchParams<{ username?: string }>();
  const [username, setUsername] = useState(typeof params.username === "string" ? params.username : "");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors<keyof SignInDraft>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // one sign-in at a time, even with fast double taps
  const passwordRef = useRef<InputRef>(null);

  const submit = async () => {
    if (busyRef.current) return;
    const found = checkSignIn({ username, password });
    setErrors(found);
    // Shown beside the button, where the eye is after tapping it; each field also names its own problem.
    setAlert(hasErrors(found) ? "Please check the highlighted fields." : null);
    if (hasErrors(found)) return;
    busyRef.current = true;
    setBusy(true);
    const entered = { username, password };
    setPassword(""); // the password leaves the screen's memory as soon as it is sent
    try {
      const result = await client.signIn(entered);
      if (result.ok) {
        dispatch({ type: "reset" });
        setSession(result.session);
        enterWallet();
        return;
      }
      setAlert(explainAuthError(result.error, "signIn"));
    } catch {
      setAlert(explainAuthError({ kind: "offline" }, "signIn"));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Screen>
      <AppText variant="title" accessibilityRole="header">
        Welcome back
      </AppText>
      <AppText variant="small">Sign in to see your wallet, savings and activity.</AppText>
      {client.mode === "native" ? <ConnectedNotice /> : <PracticeNotice />}
      <Field
        label="Username"
        value={username}
        onChangeText={setUsername}
        error={errors.username}
        autoComplete="username"
        textContentType="username"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        submitBehavior="submit"
        maxLength={128}
      />
      <Field
        ref={passwordRef}
        label="Password"
        secret
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        maxLength={256}
      />
      <FormAlert message={alert} />
      <Button label={busy ? "Signing in…" : "Sign in"} icon="arrowRight" disabled={busy} onPress={submit} />
      {client.canRegister ? (
        <Button label="New here? Create account" tone="quiet" onPress={() => router.replace("/create-account")} />
      ) : null}
      {client.mode === "practice" ? <OutcomePicker /> : null}
    </Screen>
  );
}
