import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { colors, radius, space } from "@/theme";

// The one message for a refused sign-in or registration, announced as soon as it appears.
export function FormAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View style={styles.box} accessible accessibilityRole="alert" accessibilityLiveRegion="assertive">
      <AppText style={styles.text}>{message}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.errorBg, borderRadius: radius.control, padding: space.md, borderWidth: 1, borderColor: "#E7B7BC" },
  text: { color: colors.error },
});
