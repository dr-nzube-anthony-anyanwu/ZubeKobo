import { StyleSheet, Text, type TextProps } from "react-native";

import { fonts, useStyles, type Palette } from "@/theme";

type Variant = "display" | "title" | "heading" | "body" | "strong" | "small" | "label" | "amount" | "mono";

// Text that follows the brand type scale. Font scaling stays on everywhere. Only the two largest
// heading sizes stop growing at a limit, because they are already big and would otherwise split words.
const maxScale: Partial<Record<Variant, number>> = { display: 1.3, title: 1.5 };

export function AppText({ variant = "body", style, maxFontSizeMultiplier, ...rest }: TextProps & { variant?: Variant }) {
  const styles = useStyles(makeStyles);
  return (
    <Text
      {...rest}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? maxScale[variant]}
      style={[styles.base, styles[variant], style]}
    />
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  base: { color: colors.ink, fontFamily: fonts.body, fontSize: 16, lineHeight: 24 },
  display: { fontFamily: fonts.heading, fontSize: 34, lineHeight: 40, letterSpacing: -1 },
  title: { fontFamily: fonts.heading, fontSize: 26, lineHeight: 32, letterSpacing: -0.6 },
  heading: { fontFamily: fonts.headingBold, fontSize: 19, lineHeight: 26, letterSpacing: -0.3 },
  body: {},
  strong: { fontFamily: fonts.bodyMedium },
  small: { fontSize: 14, lineHeight: 20, color: colors.muted },
  label: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18, letterSpacing: 0.3, color: colors.muted },
  amount: { fontFamily: fonts.bodyBold, fontVariant: ["tabular-nums"] },
  mono: { fontFamily: fonts.mono, fontSize: 15, lineHeight: 22, letterSpacing: 0.5 },
});
