import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Icon } from "@/components/ui/Icon";
import { colors, radius, space } from "@/theme";

// Shown on sign-in in connected mode, instead of the practice notice.
export function ConnectedNotice() {
  return (
    <View style={styles.box} accessible accessibilityRole="text">
      <Icon name="shield" size={20} color={colors.emerald} />
      <AppText variant="small" style={styles.text}>
        Signing in to the ZubeKobo running on your computer. Use an account you created in the web app. Fictional money only.
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: "row", gap: space.sm, alignItems: "flex-start", backgroundColor: "#EAF7C8", borderRadius: radius.control, padding: space.sm + 4 },
  text: { flex: 1, color: colors.ink },
});
