import { useState } from "react";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { ConnectedActivity } from "@/components/ConnectedActivity";
import { HoldsCard } from "@/components/HoldsCard";
import { RecentTransfers } from "@/components/RecentTransfers";
import { ShareStatement } from "@/components/ShareStatement";
import { FixtureGate } from "@/components/FixtureGate";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Screen } from "@/components/ui/Screen";
import { usePreview } from "@/fixtures/PreviewProvider";
import { useAuth } from "@/lib/auth/AuthProvider";
import { electricityReceipt, previewTransfer } from "@/fixtures/story";
import { formatKobo, HIDDEN_AMOUNT, spokenKobo } from "@/lib/money";
import { space, useColors, useStyles, type Palette } from "@/theme";

// An illustrative transfer review. "Preview hold" only changes the shared fixture state: no payment
// engine, no PIN, no network. A hold reserves money; it is never shown as a completed debit.
export function PaymentsScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { state, totals, dispatch } = usePreview();
  const { session } = useAuth();
  // Connected: the customer's real activity. The illustrative hold stays in practice mode only, so it can
  // never be mistaken for a real payment.
  if (session?.mode === "native") {
    return (
      <ConnectedPayments />
    );
  }
  const held = state.held;
  const money = (kobo: number) => (state.hidden ? HIDDEN_AMOUNT : formatKobo(kobo));

  return (
    <Screen>
      <FixtureGate>
        <Card>
          <AppText variant="label">Transfer review · illustration</AppText>
          <AppText variant="heading" accessibilityRole="header">
            Send {formatKobo(previewTransfer.amountKobo)} to {previewTransfer.recipient}?
          </AppText>
          <AppText variant="small">{previewTransfer.recipientNote}</AppText>
          <AppText variant="small">{previewTransfer.reason}</AppText>

          <View
            style={styles.totals}
            accessible
            accessibilityLiveRegion="polite"
            accessibilityLabel={
              state.hidden
                ? "Balances hidden"
                : `Available ${spokenKobo(totals.availableKobo)}. Held ${spokenKobo(totals.heldKobo)}. Saved ${spokenKobo(totals.savedKobo)}.`
            }
          >
            <Total label="Available" value={money(totals.availableKobo)} />
            <Total label="Held" value={money(totals.heldKobo)} tone={held ? "warning" : undefined} />
            <Total label="Saved" value={money(totals.savedKobo)} />
          </View>

          {held ? (
            <View style={styles.heldNote} accessible accessibilityLiveRegion="polite">
              <Icon name="shield" size={20} color={colors.warning} />
              <AppText variant="small" style={styles.heldText}>
                Held for review. {previewTransfer.recipient} has received ₦0. The money is reserved, not sent.
              </AppText>
            </View>
          ) : null}

          <Button
            label={held ? "Hold in place" : "Preview hold"}
            icon="shield"
            disabled={held}
            onPress={() => dispatch({ type: "hold" })}
            hint="Reserves ₦20,000 in this preview. Nothing is sent."
          />
          {held ? <Button label="Cancel hold" tone="secondary" onPress={() => dispatch({ type: "cancelHold" })} /> : null}
          <AppText variant="small">An example only. No PIN is asked for and no money moves.</AppText>
        </Card>

        <Card>
          <AppText variant="heading" accessibilityRole="header">
            Payments
          </AppText>
          <Button
            label={`${electricityReceipt.title} receipt`}
            icon="receipt"
            tone="quiet"
            onPress={() => router.push("/receipt")}
          />
          <Button label="How Shield reviews a transfer" icon="shield" tone="quiet" onPress={() => router.push("/shield")} />
        </Card>
      </FixtureGate>
    </Screen>
  );
}

function Total({ label, value, tone }: { label: string; value: string; tone?: "warning" }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.total}>
      <AppText variant="label">{label}</AppText>
      <AppText variant="amount" style={tone === "warning" ? { color: colors.warning } : undefined}>
        {value}
      </AppText>
    </View>
  );
}

// M8.5: the Payments hub in connected mode: every way to move money, then Shield checks, recent transfers
// (each opens its receipt) and the full statement. Pull down to load it all again.
function ConnectedPayments() {
  const styles = useStyles(makeStyles);
  const [round, setRound] = useState(0);
  return (
    <Screen onRefresh={() => setRound((r) => r + 1)}>
      <View style={styles.moneyActions}>
        <Button label="Send money" icon="send" onPress={() => router.push("/send")} />
        <Button label="Receive money" icon="arrowDown" tone="secondary" onPress={() => router.push("/receive")} />
        <Button label="Scan a QR code" icon="qr" tone="secondary" onPress={() => router.push("/scan")} />
        <Button label="Pay bills" icon="bolt" tone="secondary" onPress={() => router.push("/bills")} />
        <Button label="Saved recipients" icon="user" tone="quiet" onPress={() => router.push("/recipients")} />
      </View>
      <View key={round} style={styles.moneyActions}>
        <HoldsCard />
        <RecentTransfers />
        <ConnectedActivity />
        <ShareStatement />
      </View>
      <Button label="How Shield reviews a transfer" icon="shield" tone="quiet" onPress={() => router.push("/shield")} />
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  moneyActions: { gap: space.sm + 4 },
  totals: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.md,
    paddingVertical: space.sm + 4,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
  total: { minWidth: 96, flexGrow: 1 },
  heldNote: { flexDirection: "row", gap: space.sm, backgroundColor: colors.warningBg, borderRadius: 14, padding: space.sm + 4 },
  heldText: { flex: 1, color: colors.ink },
});
