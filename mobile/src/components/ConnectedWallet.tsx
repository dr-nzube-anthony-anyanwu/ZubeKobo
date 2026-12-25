import * as Clipboard from "expo-clipboard";
import { useEffect, useState } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { AppSelf, Limits, NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { Icon } from "@/components/ui/Icon";
import { formatKobo, groupAccountNumber, HIDDEN_AMOUNT, spokenKobo } from "@/lib/money";
import { buzz } from "@/lib/useAction";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { fonts, space, useColors, useStyles, type Palette } from "@/theme";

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
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const read = useConnectedRead(loadWallet);
  // M8.6: hide amounts (also from TalkBack) with a short fade, and copy the account number.
  const [hidden, setHidden] = useState(false);
  const [copied, setCopied] = useState(false);
  const reduced = useReducedMotion();
  const [fade] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduced) {
      fade.setValue(1);
      return;
    }
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [hidden, reduced, fade]);
  const money = (kobo: number) => (hidden ? HIDDEN_AMOUNT : formatKobo(kobo));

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
        <AppText variant="label" style={{ color: colors.onLime }}>
          {tierNames[limits.tier] ?? limits.tier}
        </AppText>
      </View>
      <View style={styles.top}>
        <View style={styles.flex} accessible accessibilityLabel={hidden ? "Available balance hidden" : `Available, ${spokenKobo(w.availableKobo)}`}>
          <AppText variant="label" style={styles.muted}>
            Available now
          </AppText>
          <Animated.View style={{ opacity: fade }}>
            <AppText variant="amount" style={styles.amount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
              {money(w.availableKobo)}
            </AppText>
          </Animated.View>
        </View>
        <Pressable
          onPress={() => {
            buzz("tap");
            setHidden((h) => !h);
          }}
          accessibilityRole="switch"
          accessibilityLabel="Hide balances"
          accessibilityState={{ checked: hidden }}
          style={styles.iconButton}
        >
          <Icon name={hidden ? "eye" : "eyeOff"} color={colors.lime} />
        </Pressable>
      </View>
      <View accessible accessibilityLabel={hidden ? "Daily allowance hidden" : `You can send ${spokenKobo(limits.remainingKobo)} more today, up to ${spokenKobo(limits.perPaymentKobo)} per payment`}>
        <AppText variant="label" style={styles.muted}>
          Left to send today
        </AppText>
        <AppText variant="amount" style={styles.small}>
          {money(limits.remainingKobo)}
        </AppText>
      </View>
      <View style={[styles.account, styles.top]}>
        <View style={styles.flex} accessible accessibilityLabel={`Account number ${w.accountNumber.split("").join(" ")}`}>
          <AppText variant="label" style={styles.muted}>
            Account
          </AppText>
          <AppText style={styles.accountText}>{groupAccountNumber(w.accountNumber)}</AppText>
        </View>
        <Pressable
          onPress={() =>
            void Clipboard.setStringAsync(w.accountNumber).then(() => {
              buzz("tap");
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            })
          }
          accessibilityRole="button"
          accessibilityLabel={copied ? "Account number copied" : "Copy account number"}
          style={styles.iconButton}
        >
          <Icon name={copied ? "check" : "copy"} color={colors.lime} />
        </Pressable>
      </View>
    </Card>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  card: { gap: space.md },
  top: { flexDirection: "row", alignItems: "center", gap: space.sm },
  flex: { flex: 1 },
  iconButton: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 24 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm + 4 },
  tier: { alignSelf: "flex-start", backgroundColor: colors.lime, borderRadius: 999, paddingHorizontal: space.sm + 4, paddingVertical: space.xs },
  muted: { color: colors.onEmeraldMuted },
  amount: { color: colors.onWallet, fontSize: 38, lineHeight: 46 },
  small: { color: colors.onWallet, fontSize: 18, lineHeight: 26 },
  account: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.walletLine, paddingTop: space.sm + 4 },
  accountText: { color: colors.onWallet, fontFamily: fonts.mono, letterSpacing: 1 },
});
