import { StyleSheet, Text, type TextProps } from "react-native";

import { colors, fonts } from "@/theme";

type Variant = "display" | "title" | "heading" | "body" | "strong" | "small" | "label" | "amount" | "mono";

// Text that follows the brand type scale. Font scaling stays on so large text works everywhere.
export function AppText({ variant = "body", style, ...rest }: TextProps & { variant?: Variant }) {
  return <Text {...rest} style={[styles.base, styles[variant], style]} />;
}

const styles = StyleSheet.create({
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
