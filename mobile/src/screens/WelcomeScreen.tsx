import { router, useFocusEffect } from "expo-router";
import { setStatusBarStyle } from "expo-status-bar";
import { useCallback } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppText } from "@/components/ui/AppText";
import { BrandMark } from "@/components/ui/BrandMark";
import { Button } from "@/components/ui/Button";
import { usePreview } from "@/fixtures/PreviewProvider";
import { colors, space } from "@/theme";

// The first screen. One action only: sign-in and account creation arrive in M8.2, so they are not shown.
export function WelcomeScreen() {
  const { dispatch } = usePreview();
  // Light status bar icons on emerald while Welcome is showing; dark again everywhere else.
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle("light");
      return () => setStatusBarStyle("dark");
    }, []),
  );
  const explore = () => {
    dispatch({ type: "reset" }); // every visit starts from the same payday
    router.push("/home");
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.body}>
        <View style={styles.brand}>
          <BrandMark width={120} tone="dark" />
          <AppText variant="heading" style={styles.wordmark} aria-hidden>
            ZubeKobo
          </AppText>
        </View>
        <View style={styles.copy}>
          <AppText variant="display" style={styles.title} accessibilityRole="header">
            Every kobo accounted for.
          </AppText>
          <AppText style={styles.lead}>
            Follow one payday in Abuja: pay for electricity, put money towards a laptop and see what is left.
          </AppText>
        </View>
      </View>
      <View style={styles.actions}>
        <Button label="Explore a payday" icon="arrowRight" onPress={explore} hint="Opens a sample wallet" />
        <AppText variant="small" style={styles.note}>
          Sample funds. No real money moves.
        </AppText>
      </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.emerald },
  scroll: { flexGrow: 1, paddingHorizontal: space.lg },
  body: { flexGrow: 1, justifyContent: "center", gap: space.xl, paddingVertical: space.lg },
  brand: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.md },
  wordmark: { color: colors.ivory, fontSize: 24, lineHeight: 30 },
  copy: { gap: space.md },
  title: { color: colors.ivory, fontSize: 40, lineHeight: 46 },
  lead: { color: colors.onEmeraldMuted, fontSize: 17, lineHeight: 26 },
  actions: { gap: space.md, paddingBottom: space.lg },
  note: { color: colors.onEmeraldMuted, textAlign: "center" },
});
