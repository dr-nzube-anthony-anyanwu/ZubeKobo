import { ActivityIndicator, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import type { Goals, NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { formatKobo, spokenKobo } from "@/lib/money";
import { colors, radius, space } from "@/theme";

const loadGoals = (c: NativeAuth) => c.get<Goals>("/savings");

// The customer's own savings goals from Java. Progress is Java's figure; the app only draws it.
export function ConnectedSavings() {
  const read = useConnectedRead(loadGoals);

  if (read.status === "loading" && !read.data) {
    return (
      <Card accessible accessibilityLabel="Loading your savings">
        <View style={styles.row}>
          <ActivityIndicator color={colors.emerald} />
          <AppText>Loading your savings…</AppText>
        </View>
      </Card>
    );
  }
  if (!read.data) {
    return (
      <Card tone="warning">
        <AppText variant="small" style={{ color: colors.ink }}>
          Your savings could not load. Check the USB connection and that ZubeKobo is running.
        </AppText>
        <Button label="Retry" icon="arrowRight" onPress={read.reload} />
      </Card>
    );
  }
  const goals = read.data.goals;
  if (goals.length === 0) {
    return (
      <Card>
        <AppText variant="heading" accessibilityRole="header">
          No savings goals yet
        </AppText>
        <AppText variant="small" style={{ color: colors.ink }}>
          Create a goal in the web app, under Savings. It will appear here.
        </AppText>
      </Card>
    );
  }
  return (
    <>
      {goals.map((g) => (
        <Card key={g.id}>
          <View style={styles.head}>
            <View style={styles.icon}>
              <Icon name="save" color={colors.emerald} />
            </View>
            <AppText variant="heading" accessibilityRole="header" style={styles.flex}>
              {g.name}
            </AppText>
          </View>
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`${g.name}: ${spokenKobo(g.balanceKobo)} saved of ${spokenKobo(g.targetKobo)}${g.status === "CLOSED" ? ", closed" : g.reached ? ", target reached" : ""}`}
            accessibilityValue={{ min: 0, max: 100, now: g.progressPercent }}
          >
            <AppText variant="amount" style={styles.amount}>
              {formatKobo(g.balanceKobo)}
            </AppText>
            <AppText variant="small">
              saved of {formatKobo(g.targetKobo)} · {g.progressPercent}%
              {g.targetDate ? ` · by ${g.targetDate}` : ""}
            </AppText>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${g.progressPercent}%` }]} />
            </View>
          </View>
          {g.status === "CLOSED" ? <AppText variant="small">Closed.</AppText> : g.reached ? <AppText variant="strong">Target reached.</AppText> : null}
        </Card>
      ))}
      <AppText variant="small" style={styles.note}>
        Add, withdraw or close goals in the web app for now.
      </AppText>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm + 4 },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm + 4 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#EAF7C8", alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  amount: { fontSize: 28, lineHeight: 36 },
  track: { height: 12, borderRadius: radius.pill, backgroundColor: colors.line, marginTop: space.sm, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: colors.leaf, borderRadius: radius.pill },
  note: { textAlign: "center" },
});
