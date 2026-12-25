import { Pressable, StyleSheet, View, type PressableProps } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Icon, type IconName } from "@/components/ui/Icon";
import { radius, space, TOUCH, useStyles, type Palette } from "@/theme";

type Tone = "primary" | "secondary" | "quiet" | "danger" | "onDark" | "onDarkQuiet";

type Props = Omit<PressableProps, "children" | "style"> & {
  label: string;
  tone?: Tone;
  icon?: IconName;
  /** Extra words for TalkBack when the visible label alone is not enough. */
  hint?: string;
};

// Every button is at least 48 dp tall and says what it does. Disabled buttons stay readable.
export function Button({ label, tone = "primary", icon, hint, disabled, ...rest }: Props) {
  const t = useStyles(makeTones)[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      android_ripple={{ color: t.ripple }}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: t.bg, borderColor: t.border },
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
      {...rest}
    >
      <View style={styles.row}>
        {icon ? <Icon name={icon} size={20} color={t.fg} /> : null}
        <AppText variant="strong" style={[styles.text, { color: t.fg }]}>
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

const makeTones = (colors: Palette): Record<Tone, { bg: string; fg: string; border: string; ripple: string }> => ({
  // Dark text on lime, always, in both palettes.
  primary: { bg: colors.lime, fg: colors.onLime, border: colors.lime, ripple: colors.limeRipple },
  secondary: { bg: colors.white, fg: colors.emerald, border: colors.emerald, ripple: colors.line },
  quiet: { bg: "transparent", fg: colors.emerald, border: colors.line, ripple: colors.line },
  danger: { bg: colors.white, fg: colors.error, border: colors.error, ripple: colors.errorBg },
  // For the wallet surface (Welcome, the lock screen).
  onDark: { bg: "transparent", fg: colors.onWallet, border: colors.onWallet, ripple: colors.walletRipple },
  onDarkQuiet: { bg: "transparent", fg: colors.lime, border: "transparent", ripple: colors.walletRipple },
});

const styles = StyleSheet.create({
  base: {
    minHeight: TOUCH,
    borderRadius: radius.control,
    borderWidth: 1.5,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    justifyContent: "center",
    overflow: "hidden",
  },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm, flexWrap: "wrap" },
  text: { textAlign: "center" },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
});
