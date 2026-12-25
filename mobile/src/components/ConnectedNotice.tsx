import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Icon } from "@/components/ui/Icon";
import { radius, space, useColors, useStyles, type Palette } from "@/theme";

// Shown on sign-in and create account in connected mode, instead of the practice notice.
export function ConnectedNotice() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.box} accessible accessibilityRole="text">
      <Icon name="shield" size={20} color={colors.emerald} />
      <AppText variant="small" style={styles.text}>
        Connected to the ZubeKobo running on your computer. The same account works here and in the web app. Use made-up details and fictional money only.
      </AppText>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  box: { flexDirection: "row", gap: space.sm, alignItems: "flex-start", backgroundColor: colors.mint, borderRadius: radius.control, padding: space.sm + 4 },
  text: { flex: 1, color: colors.ink },
});
