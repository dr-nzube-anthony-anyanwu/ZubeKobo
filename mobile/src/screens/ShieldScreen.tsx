import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Card } from "@/components/ui/Card";
import { Screen } from "@/components/ui/Screen";
import { shieldSteps } from "@/fixtures/story";
import { space, useColors, useStyles, type Palette } from "@/theme";

// A read-only walkthrough. Nothing here can be changed or approved.
export function ShieldScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <Screen>
      <AppText variant="title" accessibilityRole="header">
        How Shield reviews a transfer
      </AppText>
      <AppText variant="small">
        In ZubeKobo, Shield can pause a payment that looks unusual. Here is what happens, step by step.
      </AppText>
      {shieldSteps.map((step, i) => (
        <Card key={step.title} style={styles.step}>
          <View style={styles.number} aria-hidden>
            <AppText variant="strong" style={{ color: colors.onLime }}>
              {i + 1}
            </AppText>
          </View>
          <View style={styles.text} accessible accessibilityLabel={`Step ${i + 1} of ${shieldSteps.length}. ${step.title}. ${step.text}`}>
            <AppText variant="heading">{step.title}</AppText>
            <AppText variant="small" style={{ color: colors.ink }}>
              {step.text}
            </AppText>
          </View>
        </Card>
      ))}
      <AppText variant="small" style={styles.note}>
        A hold like this is one possible outcome, not a fixed rule. This walkthrough is read-only.
      </AppText>
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  step: { flexDirection: "row", gap: space.md },
  number: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, gap: space.xs },
  note: { textAlign: "center" },
});
