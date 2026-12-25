import type { ReactNode } from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";

import { space, useColors, useStyles, type Palette } from "@/theme";

type Props = {
  children: ReactNode;
  edges?: Edge[];
  /** M8.5: pull down to load again (connected screens). */
  onRefresh?: () => void;
  refreshing?: boolean;
};

// A scrolling page inside the safe area. Tabs and stack headers already cover the edges they own,
// so screens pass only the edges left uncovered.
export function Screen({ children, edges = ["left", "right"], onRefresh, refreshing = false }: Props) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <SafeAreaView style={styles.safe} edges={edges}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.emerald]} tintColor={colors.emerald} /> : undefined
        }
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.ivory },
  content: { padding: space.md, paddingBottom: space.xl, gap: space.md },
});
