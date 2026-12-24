import { StyleSheet, View, type ViewProps } from "react-native";

import { colors, radius, space } from "@/theme";

export function Card({ style, tone = "paper", ...rest }: ViewProps & { tone?: "paper" | "emerald" | "warning" }) {
  return <View {...rest} style={[styles.base, styles[tone], style]} />;
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.panel, padding: space.md + 4, gap: space.sm },
  paper: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  emerald: { backgroundColor: colors.emerald },
  warning: { backgroundColor: colors.warningBg, borderWidth: 1, borderColor: "#F0C78A" },
});
