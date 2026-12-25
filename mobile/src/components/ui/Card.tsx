import { StyleSheet, View, type ViewProps } from "react-native";

import { radius, space, useStyles, type Palette } from "@/theme";

export function Card({ style, tone = "paper", ...rest }: ViewProps & { tone?: "paper" | "emerald" | "warning" }) {
  const styles = useStyles(makeStyles);
  return <View {...rest} style={[styles.base, styles[tone], style]} />;
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  base: { borderRadius: radius.panel, padding: space.md + 4, gap: space.sm },
  paper: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  emerald: { backgroundColor: colors.wallet },
  warning: { backgroundColor: colors.warningBg, borderWidth: 1, borderColor: colors.warningLine },
});
