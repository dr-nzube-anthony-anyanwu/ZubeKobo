import { StyleSheet, View } from "react-native";

import { ConnectedSavings } from "@/components/ConnectedSavings";
import { FixtureGate } from "@/components/FixtureGate";
import { AppText } from "@/components/ui/AppText";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/lib/auth/AuthProvider";
import { usePreview } from "@/fixtures/PreviewProvider";
import { laptopGoal } from "@/fixtures/story";
import { formatKobo, HIDDEN_AMOUNT, percentOf, spokenKobo } from "@/lib/money";
import { radius, space, useColors, useStyles, type Palette } from "@/theme";

export function SavingsScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { session } = useAuth();
  const { state, totals } = usePreview();
  if (session?.mode === "native") {
    return (
      <Screen>
        <ConnectedSavings />
      </Screen>
    );
  }
  const pct = percentOf(totals.savedKobo, laptopGoal.targetKobo);
  const toGo = laptopGoal.targetKobo - totals.savedKobo;
  const money = (kobo: number) => (state.hidden ? HIDDEN_AMOUNT : formatKobo(kobo));

  return (
    <Screen>
      <FixtureGate>
        <Card>
          <View style={styles.head}>
            <View style={styles.icon}>
              <Icon name="laptop" color={colors.emerald} />
            </View>
            <AppText variant="heading" accessibilityRole="header" style={styles.flex}>
              {laptopGoal.name}
            </AppText>
          </View>
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={
              state.hidden
                ? `${laptopGoal.name} goal, ${pct} percent saved`
                : `${laptopGoal.name} goal, ${spokenKobo(totals.savedKobo)} saved of ${spokenKobo(laptopGoal.targetKobo)}`
            }
            accessibilityValue={{ min: 0, max: 100, now: pct }}
          >
            <AppText variant="amount" style={styles.amount}>
              {money(totals.savedKobo)}
            </AppText>
            <AppText variant="small">
              saved of {money(laptopGoal.targetKobo)} · {pct}%
            </AppText>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${pct}%` }]} />
            </View>
          </View>
          <AppText variant="small" style={{ color: colors.ink }}>
            {state.hidden ? "Amounts hidden." : `${formatKobo(toGo)} to go.`} This money is still yours, kept apart from everyday spending.
          </AppText>
        </Card>
        <Card>
          <AppText variant="heading" accessibilityRole="header">
            Where it came from
          </AppText>
          <AppText variant="small" style={{ color: colors.ink }}>
            On payday you moved {money(totals.savedKobo)} from your wallet to this goal. A preview hold in Payments does not
            touch it.
          </AppText>
        </Card>
      </FixtureGate>
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: space.sm + 4 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.mint, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  amount: { fontSize: 30, lineHeight: 38 },
  track: { height: 12, borderRadius: radius.pill, backgroundColor: colors.line, marginTop: space.sm, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: colors.leaf, borderRadius: radius.pill },
});
