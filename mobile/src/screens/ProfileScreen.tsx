import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Screen } from "@/components/ui/Screen";
import { usePreview } from "@/fixtures/PreviewProvider";
import type { FixtureStatus } from "@/fixtures/preview";
import { sampleWallet } from "@/fixtures/story";
import { colors, space } from "@/theme";

// Development fixture controls are compiled in only for development builds (__DEV__), so a future
// release or connected build never shows them.
const fixtureChoices: { status: FixtureStatus; label: string }[] = [
  { status: "loading", label: "Show loading" },
  { status: "empty", label: "Show empty" },
  { status: "error", label: "Show error" },
];

export function ProfileScreen() {
  const { state, dispatch } = usePreview();

  const exit = () => {
    dispatch({ type: "reset" });
    if (router.canDismiss()) router.dismissAll();
    else router.replace("/");
  };

  return (
    <Screen>
      <Card>
        <AppText variant="heading" accessibilityRole="header">
          {sampleWallet.name} · sample profile
        </AppText>
        <AppText variant="small" style={{ color: colors.ink }}>
          {sampleWallet.tier}. {sampleWallet.tierNote}
        </AppText>
      </Card>

      <Card>
        <AppText variant="heading" accessibilityRole="header">
          About this preview
        </AppText>
        <AppText variant="small" style={{ color: colors.ink }}>
          Everything here is fictional sample data stored only on this phone while the app is open. Nothing is sent to
          ZubeKobo or any bank. There is no sign-in, no PIN and no real money. Signing in arrives in a later version.
        </AppText>
      </Card>

      {__DEV__ ? (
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
            <Button
              label="Restore sample data"
              tone="secondary"
              disabled={state.status === "ready"}
              onPress={() => dispatch({ type: "retry" })}
            />
          </View>
        </Card>
      ) : null}

      <Button label="Exit preview" icon="logout" tone="danger" onPress={exit} hint="Clears the preview and returns to Welcome" />
    </Screen>
  );
}

const styles = StyleSheet.create({ choices: { gap: space.sm } });
