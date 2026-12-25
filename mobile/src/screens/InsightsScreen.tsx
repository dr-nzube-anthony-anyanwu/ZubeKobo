import { StyleSheet, View } from "react-native";

import { ConnectedInsights } from "@/components/ConnectedInsights";
import { FixtureGate } from "@/components/FixtureGate";
import { AppText } from "@/components/ui/AppText";
import { Card } from "@/components/ui/Card";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/lib/auth/AuthProvider";
import { allocationInsight, OPENING_KOBO } from "@/fixtures/story";
import { formatKobo, percentOf, spokenKobo } from "@/lib/money";
import { radius, space, useColors, useStyles, type Palette } from "@/theme";

// One stacked bar of the payday and a table-like list beneath it, so the split is never colour alone.
// Prewritten: no AI service is called.

export function InsightsScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const barColors = [colors.emerald, colors.leaf, colors.chartThird] as const;
  const { session } = useAuth();
  if (session?.mode === "native") {
    return (
      <Screen>
        <ConnectedInsights />
      </Screen>
    );
  }
  const parts = allocationInsight.split.map((p, i) => ({
    ...p,
    pct: percentOf(p.kobo, OPENING_KOBO),
    color: barColors[i] ?? colors.muted,
  }));

  return (
    <Screen>
      <FixtureGate>
        <Card>
          <AppText variant="label">December · payday</AppText>
          <AppText variant="title" accessibilityRole="header">
            {allocationInsight.heading}
          </AppText>
          <AppText style={{ color: colors.ink }}>{allocationInsight.body}</AppText>

          <View style={styles.bar} aria-hidden>
            {parts.map((p) => (
              <View key={p.label} style={[styles.segment, { flex: p.pct, backgroundColor: p.color }]} />
            ))}
          </View>

          <View accessibilityRole="list">
            {parts.map((p) => (
              <View
                key={p.label}
                style={styles.row}
                accessible
                accessibilityLabel={`${p.label}: ${spokenKobo(p.kobo)}, ${p.pct} percent of payday`}
              >
                <View style={[styles.swatch, { backgroundColor: p.color }]} />
                <AppText style={styles.flex}>{p.label}</AppText>
                <AppText variant="amount">{formatKobo(p.kobo)}</AppText>
                <AppText variant="small" style={styles.pct}>
                  {p.pct}%
                </AppText>
              </View>
            ))}
          </View>
        </Card>
        <AppText variant="small" style={styles.note}>
          {allocationInsight.note}
        </AppText>
      </FixtureGate>
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  bar: { flexDirection: "row", height: 16, gap: 2, borderRadius: radius.pill, overflow: "hidden", marginVertical: space.sm },
  segment: { height: "100%" },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 40, borderTopWidth: 1, borderTopColor: colors.line },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  flex: { flex: 1 },
  pct: { minWidth: 40, textAlign: "right" },
  note: { textAlign: "center" },
});
