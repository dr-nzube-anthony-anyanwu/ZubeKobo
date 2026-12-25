import { useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { ActivityIndicator, Share, StyleSheet, View } from "react-native";

import { DetailRow } from "@/components/PinApproval";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Screen } from "@/components/ui/Screen";
import type { NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { formatKobo, spokenKobo } from "@/lib/money";
import { declineText, receiptText, type TransferReceipt } from "@/lib/pay";
import { lagosTime } from "@/lib/records";
import { space, useColors, useStyles, type Palette } from "@/theme";

// M8.5: one transfer receipt exactly as Java returns it (GET /app/payments/{id}), with Share. Every shared
// copy says it is simulated.
export function TransferReceiptScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const valid = typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
  const load = useCallback((client: NativeAuth) => client.get<TransferReceipt>(`/payments/${valid}`), [valid]);
  const read = useConnectedRead(load);
  const r = read.data;

  if (!valid) return <Screen><AppText>That receipt link is not valid.</AppText></Screen>;
  if (!r) {
    return (
      <Screen>
        <Card accessible accessibilityLabel={read.status === "error" ? "The receipt could not load" : "Loading the receipt"}>
          {read.status === "error" ? <AppText>The receipt could not load.</AppText> : <ActivityIndicator color={colors.emerald} />}
          {read.status === "error" ? <Button label="Retry" onPress={read.reload} /> : null}
        </Card>
      </Screen>
    );
  }
  const out = r.direction === "OUT";
  const title = !out ? "Money received" : r.state === "POSTED" ? "Transfer successful" : r.state === "HELD" ? "Held for a quick check" : "Transfer not sent";
  const rows: [string, string][] = [
    ["Amount", formatKobo(r.amountKobo)],
    [out ? "To" : "From", r.counterparty],
    ["Account", r.counterpartyReference],
    ["Date", `${lagosTime(r.at)} Lagos time`],
  ];
  if (r.reference) rows.push(["Reference", r.reference]);
  return (
    <Screen>
      <Card style={styles.card}>
        <AppText variant="title" accessibilityRole="header">
          {title}
        </AppText>
        <View accessible accessibilityLabel={spokenKobo(r.amountKobo)}>
          <AppText variant="amount" style={styles.big}>
            {formatKobo(r.amountKobo)}
          </AppText>
        </View>
        {out && r.state === "DECLINED" ? <AppText style={{ color: colors.error }}>No money moved. {declineText(r.reason)}</AppText> : null}
        <View style={styles.rows}>
          {rows.map(([k, v]) => (
            <DetailRow key={k} label={k} value={v} mono={k === "Account" || k === "Reference"} />
          ))}
        </View>
        <AppText variant="small">Simulated receipt. No real money moved.</AppText>
      </Card>
      <Button label="Share receipt" icon="receipt" onPress={() => void Share.share({ message: receiptText(rows, title) }).catch(() => {})} />
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  card: { gap: space.md },
  big: { fontSize: 30, lineHeight: 38 },
  rows: { backgroundColor: colors.raised, borderRadius: 16, paddingHorizontal: space.md, paddingVertical: space.xs },
});
