import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Icon } from "@/components/ui/Icon";
import { space, TOUCH, useColors, useStyles, type Palette } from "@/theme";

export function Checkbox({ label, checked, onChange, error }: { label: string; checked: boolean; onChange: (next: boolean) => void; error?: string }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => onChange(!checked)}
        accessibilityRole="checkbox"
        accessibilityLabel={error ? `${label}. Error: ${error}` : label}
        accessibilityState={{ checked }}
        style={styles.row}
      >
        <View style={[styles.box, checked && styles.checked, !!error && !checked && styles.invalid]}>
          {checked ? <Icon name="check" size={18} color={colors.onLime} /> : null}
        </View>
        <AppText style={styles.label}>{label}</AppText>
      </Pressable>
      {error ? (
        <AppText variant="small" style={{ color: colors.error }} aria-hidden>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  wrap: { gap: space.xs },
  row: { minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: space.sm + 4 },
  box: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.emerald,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  checked: { backgroundColor: colors.lime, borderColor: colors.lime },
  invalid: { borderColor: colors.error },
  label: { flex: 1 },
});
