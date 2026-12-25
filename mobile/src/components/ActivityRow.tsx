import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Icon, type IconName } from "@/components/ui/Icon";
import { formatKobo, HIDDEN_AMOUNT, spokenKobo } from "@/lib/money";
import { useLargeText } from "@/lib/useLargeText";
import { space, TOUCH, useColors, useStyles, type Palette } from "@/theme";

type Props = {
  icon: IconName;
  title: string;
  detail: string;
  amountKobo: number;
  hidden: boolean;
  /** A hold is shown as reserved money, never as a completed debit. */
  pending?: boolean;
  onPress?: () => void;
};

export function ActivityRow({ icon, title, detail, amountKobo, hidden, pending, onPress }: Props) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const large = useLargeText(); // at large text the amount moves under the description, so nothing splits
  const amount = hidden ? HIDDEN_AMOUNT : `${amountKobo > 0 ? "+" : ""}${formatKobo(amountKobo)}`;
  const spoken = `${title}. ${detail}. ${hidden ? "Amount hidden" : pending ? `${spokenKobo(Math.abs(amountKobo))}, not moved` : spokenKobo(amountKobo)}`;
  const amountText = (
    <AppText
      variant="amount"
      numberOfLines={1}
      style={[large ? styles.amountBelow : styles.amount, pending && { color: colors.warning }]}
    >
      {amount}
    </AppText>
  );
  const content = (
    <>
      <View style={[styles.icon, pending && styles.iconPending]}>
        <Icon name={icon} size={18} color={pending ? colors.warning : colors.emerald} />
      </View>
      <View style={styles.text}>
        <AppText variant="strong">{title}</AppText>
        <AppText variant="small">{detail}</AppText>
        {large ? amountText : null}
      </View>
      {large ? null : amountText}
    </>
  );
  if (!onPress) {
    return (
      <View style={styles.row} accessible accessibilityLabel={spoken}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint="Opens the receipt"
      android_ripple={{ color: colors.line }}
      style={styles.row}
    >
      {content}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  row: { minHeight: TOUCH + 8, flexDirection: "row", alignItems: "center", gap: space.sm + 4, paddingVertical: space.sm },
  icon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.mint, alignItems: "center", justifyContent: "center" },
  iconPending: { backgroundColor: colors.warningBg },
  text: { flex: 1 },
  amount: { textAlign: "right", flexShrink: 0 },
  amountBelow: { marginTop: space.xs },
});
