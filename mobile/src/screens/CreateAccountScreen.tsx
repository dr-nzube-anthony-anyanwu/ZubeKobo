import { router } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import type { TextInput } from "react-native";

import { FormAlert } from "@/components/FormAlert";
import { OutcomePicker } from "@/components/OutcomePicker";
import { PracticeNotice } from "@/components/PracticeNotice";
import { ConnectedNotice } from "@/components/ConnectedNotice";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Field } from "@/components/ui/Field";
import { Screen } from "@/components/ui/Screen";
import { usePreview } from "@/fixtures/PreviewProvider";
import { useAuth } from "@/lib/auth/AuthProvider";
import { enterWallet } from "@/lib/auth/navigation";
import { checkRegistration, explainAuthError, hasErrors, type FieldErrors, type RegistrationDraft } from "@/lib/auth/rules";

type InputRef = ComponentRef<typeof TextInput>;

// The same fields and rules as the server's Registration. As on the web, creating the account also signs in.
export function CreateAccountScreen() {
  const { client, setSession } = useAuth();
  const { dispatch } = usePreview();
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [errors, setErrors] = useState<FieldErrors<keyof RegistrationDraft>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const usernameRef = useRef<InputRef>(null);
  const passwordRef = useRef<InputRef>(null);

  const submit = async () => {
    if (busyRef.current) return;
    const draft = { displayName, username, password, simulationAccepted: accepted };
    const found = checkRegistration(draft);
    setErrors(found);
    // Shown beside the button, where the eye is after tapping it; each field also names its own problem.
    setAlert(hasErrors(found) ? "Please check the highlighted fields." : null);
    if (hasErrors(found)) return;
    busyRef.current = true;
    setBusy(true);
    setPassword(""); // cleared as soon as it is sent
    try {
      const result = await client.register({ displayName, username, password: draft.password, simulationAccepted: true });
      if (result.ok) {
        dispatch({ type: "reset" });
        setSession(result.session);
        enterWallet();
        return;
      }
      setAlert(explainAuthError(result.error, "register"));
    } catch {
      setAlert(explainAuthError({ kind: "offline" }, "register"));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  if (!client.canRegister) {
    return (
      <Screen>
        <AppText variant="title" accessibilityRole="header">
          Create your account on the web
        </AppText>
        <AppText>In connected mode, accounts are created in the ZubeKobo web app. Then sign in here with the same username and password.</AppText>
        <Button label="Sign in" icon="arrowRight" onPress={() => router.replace("/sign-in")} />
      </Screen>
    );
  }

  return (
    <Screen>
      <AppText variant="title" accessibilityRole="header">
        Create your account
      </AppText>
      <AppText variant="small">Choose a display name and a unique password. Use sample details here.</AppText>
      {client.mode === "native" ? <ConnectedNotice /> : <PracticeNotice />}
      <Field
        label="Display name"
        hint="What ZubeKobo calls you. Up to 60 characters."
        value={displayName}
        onChangeText={setDisplayName}
        error={errors.displayName}
        autoComplete="name"
        textContentType="nickname"
        returnKeyType="next"
        onSubmitEditing={() => usernameRef.current?.focus()}
        submitBehavior="submit"
        maxLength={60}
      />
      <Field
        ref={usernameRef}
        label="Username"
        hint="3–32 letters, numbers or underscores."
        value={username}
        onChangeText={setUsername}
        error={errors.username}
        autoComplete="username-new"
        textContentType="username"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        submitBehavior="submit"
        maxLength={34}
      />
      <Field
        ref={passwordRef}
        label="Password"
        hint="At least 15 characters. A few unrelated words work well. Don't include your name."
        secret
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        autoComplete="new-password"
        textContentType="newPassword"
        maxLength={128}
      />
      <Checkbox
        label="I understand ZubeKobo is a simulation. No real money moves."
        checked={accepted}
        onChange={setAccepted}
        error={errors.simulationAccepted}
      />
      <FormAlert message={alert} />
      <Button label={busy ? "Creating your account…" : "Create account"} icon="arrowRight" disabled={busy} onPress={submit} />
      <Button label="Already have an account? Sign in" tone="quiet" onPress={() => router.replace("/sign-in")} />
      {client.mode === "practice" ? <OutcomePicker /> : null}
    </Screen>
  );
}
