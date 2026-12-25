import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { radius, space, useStyles, type Palette } from "@/theme";

// The one message for a refused sign-in or registration, announced as soon as it appears.
export function FormAlert({ message }: { message: string | null }) {
  const styles = useStyles(makeStyles);
  if (!message) return null;
  return (
    <View style={styles.box} accessible accessibilityRole="alert" accessibilityLiveRegion="assertive">
      <AppText style={styles.text}>{message}</AppText>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  box: { backgroundColor: colors.errorBg, borderRadius: radius.control, padding: space.md, borderWidth: 1, borderColor: colors.errorLine },
  text: { color: colors.error },
});
