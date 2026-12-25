import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { Insights, NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { formatKobo, percentOf, spokenKobo } from "@/lib/money";
import { lagosMonth, monthLabel, shiftMonth } from "@/lib/records";
import { radius, space, useColors, useStyles, type Palette } from "@/theme";

// One month of the customer's own insights from Java: money in and out, spending by category and the
// checked summary (AI wording that passed every check, or ZubeKobo's template from the same facts).
// This month and up to 12 months back, as on the web.
export function ConnectedInsights() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const thisMonth = lagosMonth();
  const [month, setMonth] = useState(thisMonth);
  const load = useCallback((c: NativeAuth) => c.get<Insights>("/insights", { month }), [month]);
  const read = useConnectedRead(load);
  const earliest = shiftMonth(thisMonth, -12);

  const nav = (
    <View style={styles.nav}>
      <Button label="Earlier month" tone="quiet" disabled={month <= earliest} onPress={() => setMonth((m) => shiftMonth(m, -1))} />
      <Button label="Later month" tone="quiet" disabled={month >= thisMonth} onPress={() => setMonth((m) => shiftMonth(m, 1))} />
    </View>
  );

  if (read.status === "loading" && (!read.data || read.data.month !== month)) {
    return (
      <>
        <Card accessible accessibilityLabel={`Loading insights for ${monthLabel(month)}`}>
          <View style={styles.row}>
            <ActivityIndicator color={colors.emerald} />
            <AppText>Loading {monthLabel(month)}…</AppText>
          </View>
        </Card>
        {nav}
      </>
    );
  }
  if (!read.data) {
    return (
      <Card tone="warning">
        <AppText variant="small" style={{ color: colors.ink }}>
          Your insights could not load. Check the USB connection and that ZubeKobo is running.
        </AppText>
        <Button label="Retry" icon="arrowRight" onPress={read.reload} />
      </Card>
    );
  }

  const d = read.data;
  const total = d.out.reduce((n, c) => n + c.kobo, 0);
  const change = d.moneyOutKobo - d.previousOutKobo;
  return (
    <>
      <Card>
        <AppText variant="label">{monthLabel(d.month)}</AppText>
        <AppText variant="title" accessibilityRole="header">
          Your month
        </AppText>
        <View style={styles.totals}>
          <View style={styles.total} accessible accessibilityLabel={`Money in, ${spokenKobo(d.moneyInKobo)}`}>
            <AppText variant="label">Money in</AppText>
            <AppText variant="amount">{formatKobo(d.moneyInKobo)}</AppText>
          </View>
          <View style={styles.total} accessible accessibilityLabel={`Money out, ${spokenKobo(d.moneyOutKobo)}`}>
            <AppText variant="label">Money out</AppText>
            <AppText variant="amount">{formatKobo(d.moneyOutKobo)}</AppText>
          </View>
        </View>
        <AppText variant="small" style={{ color: colors.ink }}>
          {change === 0
            ? "The same amount out as the month before."
            : `${formatKobo(Math.abs(change))} ${change > 0 ? "more" : "less"} out than the month before.`}
        </AppText>
      </Card>

      <Card>
        <AppText variant="heading" accessibilityRole="header">
          Where it went
        </AppText>
        {d.out.length === 0 ? <AppText variant="small">No money went out this month.</AppText> : null}
        {d.out.map((c) => {
          const pct = percentOf(c.kobo, total);
          return (
            <View key={c.key} style={styles.category} accessible accessibilityLabel={`${c.label}: ${spokenKobo(c.kobo)}, ${pct} percent of money out`}>
              <View style={styles.categoryHead}>
                <AppText style={styles.flex}>{c.label}</AppText>
                <AppText variant="amount">{formatKobo(c.kobo)}</AppText>
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${pct}%` }]} />
              </View>
            </View>
          );
        })}
      </Card>

      <Card>
        <AppText variant="heading" accessibilityRole="header">
          Summary
        </AppText>
        <AppText style={{ color: colors.ink }}>{d.summary.text}</AppText>
        <AppText variant="small">
          {d.summary.source === "MODEL" ? "AI wording, checked against your records." : "Written by ZubeKobo from your records."}
          {d.summary.updating ? " A checked AI summary is being written; open this tab again shortly." : ""}
        </AppText>
      </Card>
      {nav}
    </>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm + 4 },
  nav: { flexDirection: "row", gap: space.sm, flexWrap: "wrap" },
  totals: { flexDirection: "row", flexWrap: "wrap", gap: space.lg },
  total: { minWidth: 130 },
  category: { gap: space.xs, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.sm },
  categoryHead: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  flex: { flex: 1 },
  track: { height: 10, borderRadius: radius.pill, backgroundColor: colors.line, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: colors.emerald, borderRadius: radius.pill },
});
