import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Screen } from "@/components/ui/Screen";
import { usePreview } from "@/fixtures/PreviewProvider";
import { electricityReceipt as r } from "@/fixtures/story";
import { formatKobo, HIDDEN_AMOUNT, spokenKobo } from "@/lib/money";
import { fonts, space, useColors, useStyles, type Palette } from "@/theme";

export function ReceiptScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { state } = usePreview();
  return (
    <Screen>
      <Card>
        <View style={styles.status} accessible accessibilityLabel={`${r.title}, ${r.status}`}>
          <View style={styles.check}>
            <Icon name="check" size={22} color={colors.onLime} />
          </View>
          <View>
            <AppText variant="heading" accessibilityRole="header">
              {r.title}
            </AppText>
            <AppText variant="strong" style={{ color: colors.emerald }}>
              {r.status}
            </AppText>
          </View>
        </View>
        <View accessible accessibilityLabel={state.hidden ? "Amount hidden" : `Amount ${spokenKobo(r.amountKobo)}`}>
          <AppText variant="label">Amount</AppText>
          <AppText variant="amount" style={styles.amount}>
            {state.hidden ? HIDDEN_AMOUNT : formatKobo(r.amountKobo)}
          </AppText>
        </View>
        <Row label="Provider" value={r.provider} />
        <Row label="Meter" value={r.meter} />
        <Row label="Token" value={r.token} mono />
        <Row label="Reference" value={r.reference} mono />
        <Row label="Date" value={r.date} />
      </Card>
      <AppText variant="small" style={styles.note}>
        Simulated receipt. Sample data only; no real electricity token.
      </AppText>
    </Screen>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText variant="label">{label}</AppText>
      <AppText style={mono ? styles.mono : undefined}>{value}</AppText>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  status: { flexDirection: "row", alignItems: "center", gap: space.sm + 4 },
  check: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center" },
  amount: { fontSize: 30, lineHeight: 38 },
  row: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.sm },
  mono: { fontFamily: fonts.mono },
  note: { textAlign: "center" },
});
