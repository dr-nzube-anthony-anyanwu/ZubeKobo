import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Icon } from "@/components/ui/Icon";
import { radius, space, useColors, useStyles, type Palette } from "@/theme";

// Shown on every sign-in screen while only the practice client exists.
export function PracticeNotice() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.box} accessible accessibilityRole="text">
      <Icon name="shield" size={20} color={colors.warning} />
      <AppText variant="small" style={styles.text}>
        Practice sign-in: nothing is sent and no account is created. Use made-up details and never a real password.
      </AppText>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  box: {
    flexDirection: "row",
    gap: space.sm,
    alignItems: "flex-start",
    backgroundColor: colors.warningBg,
    borderRadius: radius.control,
    padding: space.sm + 4,
  },
  text: { flex: 1, color: colors.ink },
});
