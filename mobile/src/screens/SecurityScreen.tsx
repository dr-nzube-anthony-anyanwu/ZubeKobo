import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { FormAlert } from "@/components/FormAlert";
import { NoScreenshots } from "@/components/PinApproval";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Screen } from "@/components/ui/Screen";
import type { components } from "@/lib/api/openapi.d.ts";
import { useAuth } from "@/lib/auth/AuthProvider";
import type { NativeAuth } from "@/lib/auth/native";
import { returnToStart } from "@/lib/auth/navigation";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { eventWords } from "@/lib/messages";
import { PIN_SHAPE } from "@/lib/pay";
import { lagosTime } from "@/lib/records";
import { useAction } from "@/lib/useAction";
import { space, useColors, useStyles, type Palette } from "@/theme";

type Centre = components["schemas"]["SecurityCentre"];
const loadCentre = (c: NativeAuth) => c.get<Centre>("/security");

const digits = (t: string) => t.replace(/[^0-9]/g, "").slice(0, 6);
const pinField = { keyboardType: "number-pad", inputMode: "numeric", maxLength: 6, secret: true, autoComplete: "off", importantForAutofill: "no", contextMenuHidden: true } as const;

type Task = "create" | "change" | "unfreeze";

// M8.5: the Security Centre, as on the web without passkeys (they stay on the website): create or change
// the transaction PIN, freeze and unfreeze outgoing payments, ask for a PIN reset, end sessions and sign out
// everywhere. Changing a setting needs the password again (five minutes), exactly as on the web; Java checks.
export function SecurityScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { setSession, native } = useAuth();
  const read = useConnectedRead(loadCentre);
  const action = useAction();
  const [task, setTask] = useState<Task | null>(null);
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [alert, setAlert] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const c = read.data;

  if (!c) {
    return (
      <Screen>
        {read.status === "error" ? (
          <Card tone="warning">
            <AppText style={{ color: colors.ink }}>Security could not load.</AppText>
            <Button label="Retry" onPress={read.reload} />
          </Card>
        ) : (
          <ActivityIndicator color={colors.emerald} />
        )}
      </Screen>
    );
  }

  const clear = () => {
    setPassword("");
    setPin("");
    setNewPin("");
    setConfirm("");
  };
  const finish = (text: string) => {
    clear();
    setTask(null);
    setAlert(null);
    setNote(text);
    read.reload();
  };
  const reauthenticated = c.reauthenticated;

  const confirmPassword = async () => {
    if (!password) {
      setAlert("Enter your password.");
      return;
    }
    const entered = password;
    setPassword("");
    const outcome = await action.run("/security/reauth", { password: entered });
    if (outcome.kind === "ok") {
      setAlert(null);
      read.reload();
    } else setAlert(outcome.kind === "uncertain" ? "We didn’t hear back. Please try again." : outcome.text);
  };

  const doTask = async () => {
    if (task === "create" || task === "change") {
      if (!PIN_SHAPE.test(newPin)) return setAlert("A PIN is exactly six digits.");
      if (newPin !== confirm) return setAlert("The two new PINs don’t match.");
      if (task === "change" && !PIN_SHAPE.test(pin)) return setAlert("Enter your current six-digit PIN.");
    }
    if (task === "unfreeze" && !PIN_SHAPE.test(pin)) return setAlert("Enter your six-digit PIN.");
    const body = task === "create" ? { pin: newPin } : task === "change" ? { currentPin: pin, newPin } : { pin };
    const path = task === "create" ? "/security/pin" : task === "change" ? "/security/pin/change" : "/security/unfreeze";
    clear();
    const outcome = await action.run(path, body);
    if (outcome.kind === "ok") finish(task === "unfreeze" ? "Outgoing payments are unfrozen." : task === "create" ? "Your transaction PIN is set." : "Your PIN has changed.");
    else setAlert(outcome.kind === "uncertain" ? "We didn’t hear back. Pull down to check before trying again." : outcome.text);
  };

  const simple = async (path: `/${string}`, done: string) => {
    const outcome = await action.run(path, undefined);
    if (outcome.kind === "ok") finish(done);
    else setNote(outcome.kind === "uncertain" ? "We didn’t hear back. Pull down to check." : outcome.text);
  };

  const signOutEverywhere = async () => {
    const outcome = await action.run("/security/sign-out-everywhere", undefined);
    if (outcome.kind === "ok" || outcome.kind === "failed") {
      await native?.signOut({ mode: "native", username: "", displayName: "" }).catch(() => {});
      setSession(null);
      returnToStart("/");
    } else setNote("We didn’t hear back. Please try again.");
  };

  return (
    <Screen onRefresh={read.reload} refreshing={read.status === "loading"}>
      <AppText variant="title" accessibilityRole="header">
        Security
      </AppText>
      {note ? (
        <AppText variant="strong" style={{ color: colors.emerald }} accessibilityLiveRegion="polite">
          {note}
        </AppText>
      ) : null}

      {task ? (
        <Card style={styles.gap}>
          <NoScreenshots />
          <AppText variant="heading" accessibilityRole="header">
            {task === "create" ? "Create your transaction PIN" : task === "change" ? "Change your PIN" : "Unfreeze outgoing payments"}
          </AppText>
          {!reauthenticated ? (
            <>
              <AppText variant="small">First, enter your password again. It is checked once and not kept.</AppText>
              <Field label="Password" secret value={password} onChangeText={setPassword} autoComplete="current-password" textContentType="password" maxLength={256} returnKeyType="go" onSubmitEditing={() => void confirmPassword()} />
              <FormAlert message={alert} />
              <Button label={action.busy ? "Checking…" : "Confirm password"} icon="lock" disabled={action.busy} onPress={() => void confirmPassword()} />
            </>
          ) : (
            <>
              {task === "change" || task === "unfreeze" ? (
                <Field label={task === "change" ? "Current PIN" : "Transaction PIN"} value={pin} onChangeText={(t) => setPin(digits(t))} {...pinField} />
              ) : null}
              {task !== "unfreeze" ? (
                <>
                  <Field label="New PIN" hint="Six digits. Avoid repeats, runs like 123456 and dates." value={newPin} onChangeText={(t) => setNewPin(digits(t))} {...pinField} />
                  <Field label="New PIN again" value={confirm} onChangeText={(t) => setConfirm(digits(t))} {...pinField} />
                </>
              ) : null}
              <FormAlert message={alert} />
              <Button label={action.busy ? "Saving…" : "Save"} icon="check" disabled={action.busy} onPress={() => void doTask()} />
            </>
          )}
          <Button
            label="Cancel"
            tone="quiet"
            onPress={() => {
              clear();
              setTask(null);
              setAlert(null);
            }}
          />
        </Card>
      ) : (
        <>
          <Card style={styles.gap}>
            <AppText variant="heading">Transaction PIN</AppText>
            <AppText variant="small" style={{ color: colors.ink }}>
              {!c.pinAvailable
                ? "PIN approvals are unavailable on this server, so nothing can be approved."
                : c.pinSet
                  ? "Set. Every payment, saving, loan and new recipient asks for it."
                  : "Not set yet. Create one to approve payments."}
            </AppText>
            {c.lockedUntil ? (
              <AppText style={{ color: colors.error }}>Approvals are locked until {lagosTime(c.lockedUntil)} after five wrong attempts.</AppText>
            ) : null}
            {c.recoveryRequired ? <AppText style={{ color: colors.error }}>Approvals are locked. Ask for a PIN reset below.</AppText> : null}
            {!c.pinSet || c.resetAllowed ? (
              <Button label="Create PIN" icon="lock" onPress={() => setTask("create")} />
            ) : (
              <Button label="Change PIN" tone="secondary" icon="lock" onPress={() => setTask("change")} />
            )}
            {c.recovery === "PENDING" ? (
              <AppText variant="small">PIN reset requested. A staff member reviews it (simulated).</AppText>
            ) : c.pinSet && !c.resetAllowed ? (
              <Button label="Forgot your PIN? Ask for a reset" tone="quiet" disabled={action.busy} onPress={() => void simple("/security/recovery", "PIN reset requested. A staff member reviews it (simulated).")} />
            ) : null}
          </Card>

          <Card style={styles.gap}>
            <AppText variant="heading">Freeze</AppText>
            <AppText variant="small" style={{ color: colors.ink }}>
              {c.frozen ? "Outgoing payments are frozen. Money can still come in." : "Lost your phone or saw something odd? Freeze outgoing payments at once. Money can still come in."}
            </AppText>
            {c.frozen ? (
              <Button label="Unfreeze" icon="check" onPress={() => setTask("unfreeze")} />
            ) : (
              <Button label="Freeze outgoing payments" tone="danger" disabled={action.busy} onPress={() => void simple("/security/freeze", "Outgoing payments are frozen.")} />
            )}
          </Card>

          <Card style={styles.gap}>
            <AppText variant="heading">Where you’re signed in</AppText>
            {c.sessions.map((s) => (
              <View key={s.id} style={styles.row}>
                <View style={styles.flex}>
                  <AppText variant="strong">
                    {s.label}
                    {s.current ? " · this phone" : ""}
                  </AppText>
                  <AppText variant="small">Signed in {lagosTime(s.signedInAt)}</AppText>
                </View>
                {!s.current ? (
                  <Button label="End" tone="quiet" hint={`End ${s.label}`} disabled={action.busy} onPress={() => void simple(`/security/sessions/${s.id}/revoke`, `Ended ${s.label}.`)} />
                ) : null}
              </View>
            ))}
            <Button label="Sign out everywhere" tone="danger" icon="logout" disabled={action.busy} onPress={() => void signOutEverywhere()} hint="Ends every session, including this phone" />
          </Card>

          <Card style={styles.gap}>
            <AppText variant="heading">Passkeys</AppText>
            <AppText variant="small" style={{ color: colors.ink }}>
              Passkeys are added and used on the website. On this phone, approve with your PIN.
            </AppText>
          </Card>

          {c.events.length ? (
            <Card style={styles.gap}>
              <AppText variant="heading">Recent security activity</AppText>
              {c.events.slice(0, 10).map((e) => (
                <View key={e.id} accessible>
                  <AppText variant={e.alert ? "strong" : "body"} style={e.alert ? { color: colors.warning } : undefined}>
                    {eventWords[e.kind] ?? e.kind}
                    {e.detail ? ` · ${e.detail}` : ""}
                  </AppText>
                  <AppText variant="small">{lagosTime(e.at)}</AppText>
                </View>
              ))}
            </Card>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  gap: { gap: space.sm + 4 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  flex: { flex: 1 },
});
