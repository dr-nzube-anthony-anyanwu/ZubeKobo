import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { usePreview } from "@/fixtures/PreviewProvider";
import { sampleWallet } from "@/fixtures/story";
import { formatKobo, groupAccountNumber, HIDDEN_AMOUNT, maskAccountNumber, spokenKobo } from "@/lib/money";
import { fonts, radius, space, TOUCH, useColors, useStyles, type Palette } from "@/theme";

// The emerald wallet summary. When hidden, the amounts and account number are replaced in both the
// visible text and the TalkBack label, so nothing is read aloud either.
export function BalanceCard() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { state, totals, dispatch } = usePreview();
  const hidden = state.hidden;
  const available = hidden ? HIDDEN_AMOUNT : formatKobo(totals.availableKobo);
  const availableSpoken = hidden ? "Available balance hidden" : `Available, ${spokenKobo(totals.availableKobo)}`;
  const account = hidden ? maskAccountNumber(sampleWallet.accountNumber) : groupAccountNumber(sampleWallet.accountNumber);
  const accountSpoken = hidden
    ? "Account number hidden"
    : `Sample account number ${sampleWallet.accountNumber.split("").join(" ")}`;

  return (
    <Card tone="emerald" style={styles.card}>
      <View style={styles.top}>
        <View style={styles.tier} accessible accessibilityLabel={`Verification: ${sampleWallet.tier}`}>
          <Icon name="shield" size={16} color={colors.onLime} />
          <AppText variant="label" style={styles.tierText}>
            {sampleWallet.tier}
          </AppText>
        </View>
        <Pressable
          onPress={() => dispatch({ type: "toggleHidden" })}
          accessibilityRole="switch"
          accessibilityLabel="Hide balance"
          accessibilityState={{ checked: hidden }}
          hitSlop={4}
          style={styles.eye}
        >
          <Icon name={hidden ? "eyeOff" : "eye"} color={colors.onWallet} />
          <AppText variant="label" style={styles.eyeText}>
            {hidden ? "Show" : "Hide"}
          </AppText>
        </Pressable>
      </View>

      <View accessible accessibilityLabel={availableSpoken}>
        <AppText variant="label" style={styles.muted}>
          Available now
        </AppText>
        <AppText
          variant="amount"
          style={styles.amount}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.5}
        >
          {available}
        </AppText>
      </View>

      <View style={styles.split}>
        <View style={styles.splitItem} accessible accessibilityLabel={hidden ? "Saved, hidden" : `Saved, ${spokenKobo(totals.savedKobo)}`}>
          <AppText variant="label" style={styles.muted}>
            Saved
          </AppText>
          <AppText variant="amount" style={styles.small}>
            {hidden ? HIDDEN_AMOUNT : formatKobo(totals.savedKobo)}
          </AppText>
        </View>
        {totals.heldKobo > 0 ? (
          <View
            style={styles.splitItem}
            accessible
            accessibilityLabel={hidden ? "Held for review, hidden" : `Held for review, not sent, ${spokenKobo(totals.heldKobo)}`}
          >
            <AppText variant="label" style={styles.muted}>
              Held for review
            </AppText>
            <AppText variant="amount" style={styles.small}>
              {hidden ? HIDDEN_AMOUNT : formatKobo(totals.heldKobo)}
            </AppText>
          </View>
        ) : null}
      </View>

      <View style={styles.account} accessible accessibilityLabel={accountSpoken}>
        <AppText variant="label" style={styles.muted}>
          Account
        </AppText>
        <AppText style={styles.accountText}>{account}</AppText>
      </View>
    </Card>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  card: { gap: space.md },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  tier: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    backgroundColor: colors.lime,
    borderRadius: radius.pill,
    paddingHorizontal: space.sm + 4,
    paddingVertical: space.xs,
  },
  tierText: { color: colors.onLime },
  eye: {
    minHeight: TOUCH,
    minWidth: TOUCH,
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs + 2,
    paddingHorizontal: space.sm,
    borderRadius: radius.control,
  },
  eyeText: { color: colors.onWallet },
  muted: { color: colors.onEmeraldMuted },
  amount: { color: colors.onWallet, fontSize: 38, lineHeight: 46 },
  split: { flexDirection: "row", flexWrap: "wrap", gap: space.lg },
  splitItem: { minWidth: 120 },
  small: { color: colors.onWallet, fontSize: 18, lineHeight: 26 },
  account: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.walletLine, paddingTop: space.sm + 4 },
  accountText: { color: colors.onWallet, fontFamily: fonts.mono, letterSpacing: 1 },
});
