import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DeviceList } from "@/components/DeviceList";
import { ProfileMenu } from "@/components/ProfileMenu";
import { AppearanceSetting } from "@/components/AppearanceSetting";
import { Screen } from "@/components/ui/Screen";
import { usePreview } from "@/fixtures/PreviewProvider";
import { useAuth } from "@/lib/auth/AuthProvider";
import { returnToStart } from "@/lib/auth/navigation";
import type { FixtureStatus } from "@/fixtures/preview";
import { sampleWallet } from "@/fixtures/story";
import { space, useColors } from "@/theme";

// Development fixture controls are compiled in only for development builds (__DEV__), so a future
// release or connected build never shows them.
const fixtureChoices: { status: FixtureStatus; label: string }[] = [
  { status: "loading", label: "Show loading" },
  { status: "empty", label: "Show empty" },
  { status: "error", label: "Show error" },
];

export function ProfileScreen() {
  const colors = useColors();
  const { state, dispatch } = usePreview();
  const { client, session, setSession } = useAuth();
  const [leaving, setLeaving] = useState(false);

  const exit = () => {
    dispatch({ type: "reset" });
    returnToStart();
  };
  const signOut = async () => {
    if (!session || leaving) return;
    setLeaving(true);
    try {
      await client.signOut(session);
    } finally {
      setSession(null);
      dispatch({ type: "reset" });
      returnToStart();
    }
  };
  // Development only: what happens when a session expires or is revoked (M8.3).
  const endSession = () => {
    setSession(null);
    dispatch({ type: "reset" });
    returnToStart("/session-ended");
  };

  return (
    <Screen>
      <Card>
        <AppText variant="heading" accessibilityRole="header">
          {session?.mode === "native"
            ? session.displayName
            : session
              ? `${session.displayName} · practice account`
              : `${sampleWallet.name} · sample profile`}
        </AppText>
        {session ? <AppText variant="small">Username: {session.username}</AppText> : null}
        {session?.mode === "native" ? null : (
          <AppText variant="small" style={{ color: colors.ink }}>
            {sampleWallet.tier}. {sampleWallet.tierNote}
          </AppText>
        )}
      </Card>

      {session?.mode === "native" ? (
        <>
          <ProfileMenu />
          <DeviceList />
        </>
      ) : null}

      <AppearanceSetting />

      {session?.mode === "native" ? null : (
      <Card>
        <AppText variant="heading" accessibilityRole="header">
          About this preview
        </AppText>
        <AppText variant="small" style={{ color: colors.ink }}>
          Everything here is fictional sample data stored only on this phone while the app is open. Nothing is sent to
          ZubeKobo or any bank. Sign-in is practice only: no account is created and no password is kept. There is no PIN
          and no real money. Real sign-in arrives in a later version.
        </AppText>
      </Card>
      )}

      {/* They change the practice story only, so connected mode never shows them. */}
      {__DEV__ && session?.mode !== "native" ? (
        <Card>
          <AppText variant="heading" accessibilityRole="header">
            Screen states (development)
          </AppText>
          <AppText variant="small">Current: {state.status}. Each tab shows the chosen state until you retry.</AppText>
          <View style={styles.choices}>
            {fixtureChoices.map((c) => (
              <Button
                key={c.status}
                label={c.label}
                tone="quiet"
                disabled={state.status === c.status}
                onPress={() => dispatch({ type: "setStatus", status: c.status })}
              />
            ))}
            {session?.mode === "practice" ? <Button label="Simulate the session ending" tone="quiet" onPress={endSession} /> : null}
            <Button
              label="Restore sample data"
              tone="secondary"
              disabled={state.status === "ready"}
              onPress={() => dispatch({ type: "retry" })}
            />
          </View>
        </Card>
      ) : null}

      {session ? (
        <Button label={leaving ? "Signing out…" : "Sign out"} icon="logout" tone="danger" disabled={leaving} onPress={signOut} />
      ) : (
        <Button label="Exit preview" icon="logout" tone="danger" onPress={exit} hint="Clears the preview and returns to Welcome" />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ choices: { gap: space.sm } });
