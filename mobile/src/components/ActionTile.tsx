import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Icon, type IconName } from "@/components/ui/Icon";
import { useLargeText } from "@/lib/useLargeText";
import { radius, space, TOUCH, useColors, useStyles, type Palette } from "@/theme";

// A labelled shortcut on Home. Each one opens a real screen; there are no inert buttons.
export function ActionTile({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const large = useLargeText(); // two columns would split words at large text sizes
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      android_ripple={{ color: colors.line }}
      style={({ pressed }) => [styles.tile, large && styles.full, pressed && { opacity: 0.85 }]}
    >
      <View style={styles.icon}>
        <Icon name={icon} size={20} color={colors.emerald} />
      </View>
      <AppText variant="strong" style={styles.label}>
        {label}
      </AppText>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  tile: {
    flexGrow: 1,
    flexBasis: "45%",
    minHeight: TOUCH + 8,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm + 4,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    backgroundColor: colors.white,
    borderRadius: radius.control + 4,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: "hidden",
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.mint,
    alignItems: "center",
    justifyContent: "center",
  },
  full: { flexBasis: "100%" },
  label: { flexShrink: 1, color: colors.ink },
});
