import { ActivityIndicator, StyleSheet, View } from "react-native";

import { BrandMark } from "@/components/ui/BrandMark";

// Shown while the bundled fonts load and while a saved sign-in is checked: the same emerald and ZK mark
// as the installed app's splash, so the start is branded instead of a blank screen. Fixed colours: it
// appears before the theme is known, and the splash is emerald in both modes.
export function LaunchScreen() {
  return (
    <View style={styles.cover} accessible accessibilityLabel="ZubeKobo is starting">
      <BrandMark width={140} tone="dark" />
      <ActivityIndicator color="#C1F446" style={styles.spinner} />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { flex: 1, backgroundColor: "#063F36", alignItems: "center", justifyContent: "center" },
  spinner: { marginTop: 32 },
});
