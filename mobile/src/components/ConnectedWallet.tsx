import { ActivityIndicator, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { AppSelf, Limits, NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { formatKobo, groupAccountNumber, spokenKobo } from "@/lib/money";
import { colors, fonts, space } from "@/theme";

const tierNames: Record<string, string> = {
  UNVERIFIED: "Unverified",
  TIER_1: "Tier 1 · Basic",
  TIER_2: "Tier 2 · Plus",
  TIER_3: "Tier 3 · Enhanced",
};

async function loadWallet(client: NativeAuth) {
  const [self, limits] = await Promise.all([client.get<AppSelf>("/me"), client.get<Limits>("/limits")]);
  return { self, limits };
}

// The customer's real wallet from the Java service, read-only. Java computes every figure; the app shows it.
export function ConnectedWallet() {
  const read = useConnectedRead(loadWallet);

  if (read.status === "loading" && !read.data) {
    return (
      <Card accessible accessibilityLabel="Loading your wallet">
        <View style={styles.row}>
          <ActivityIndicator color={colors.emerald} />
          <AppText>Loading your wallet…</AppText>
        </View>
      </Card>
    );
  }
  if (!read.data) {
    return (
      <Card tone="warning" accessibilityLiveRegion="polite">
        <AppText variant="heading" style={{ color: colors.warning }}>
          Your wallet could not load
        </AppText>
        <AppText variant="small" style={{ color: colors.ink }}>
          Check that the phone is connected by USB and ZubeKobo is running on your computer, then try again.
        </AppText>
        <Button label="Retry" icon="arrowRight" onPress={read.reload} />
      </Card>
    );
  }

  const { self, limits } = read.data;
  const w = self.wallet;
  return (
    <Card tone="emerald" style={styles.card}>
      <View style={styles.tier} accessible accessibilityLabel={`Verification: ${tierNames[limits.tier] ?? limits.tier}`}>
        <AppText variant="label" style={{ color: colors.ink }}>
          {tierNames[limits.tier] ?? limits.tier}
        </AppText>
      </View>
      <View accessible accessibilityLabel={`Available, ${spokenKobo(w.availableKobo)}`}>
        <AppText variant="label" style={styles.muted}>
          Available now
        </AppText>
        <AppText variant="amount" style={styles.amount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
          {formatKobo(w.availableKobo)}
        </AppText>
      </View>
      <View accessible accessibilityLabel={`You can send ${spokenKobo(limits.remainingKobo)} more today, up to ${spokenKobo(limits.perPaymentKobo)} per payment`}>
        <AppText variant="label" style={styles.muted}>
          Left to send today
        </AppText>
        <AppText variant="amount" style={styles.small}>
          {formatKobo(limits.remainingKobo)}
        </AppText>
      </View>
      <View style={styles.account} accessible accessibilityLabel={`Account number ${w.accountNumber.split("").join(" ")}`}>
        <AppText variant="label" style={styles.muted}>
          Account
        </AppText>
        <AppText style={styles.accountText}>{groupAccountNumber(w.accountNumber)}</AppText>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm + 4 },
  tier: { alignSelf: "flex-start", backgroundColor: colors.lime, borderRadius: 999, paddingHorizontal: space.sm + 4, paddingVertical: space.xs },
  muted: { color: colors.onEmeraldMuted },
  amount: { color: colors.white, fontSize: 38, lineHeight: 46 },
  small: { color: colors.white, fontSize: 18, lineHeight: 26 },
  account: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#2F6A5F", paddingTop: space.sm + 4 },
  accountText: { color: colors.ivory, fontFamily: fonts.mono, letterSpacing: 1 },
});
