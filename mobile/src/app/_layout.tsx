// Per-weight imports, so only the six weights used are bundled.
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono/500Medium";
import { PlusJakartaSans_700Bold } from "@expo-google-fonts/plus-jakarta-sans/700Bold";
import { PlusJakartaSans_800ExtraBold } from "@expo-google-fonts/plus-jakarta-sans/800ExtraBold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { LaunchScreen } from "@/components/LaunchScreen";
import { LockOverlay } from "@/components/LockOverlay";
import { PreviewProvider } from "@/fixtures/PreviewProvider";
import { AppLockProvider } from "@/lib/appLock";
import { AuthProvider, useAuth } from "@/lib/auth/AuthProvider";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { fonts, useColors, ThemeProvider } from "@/theme";

// Keep the native splash up until React can draw. From then on LaunchScreen (the same emerald and ZK mark)
// covers font loading and the check of a saved sign-in, so nobody waits on a blank or system screen.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_600SemiBold,
    Inter_700Bold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    JetBrainsMono_500Medium,
  });
  const fontsReady = loaded || !!error;

  // LaunchScreen is on screen from the first render, so the native splash can go at once.
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  if (!fontsReady) return <LaunchScreen />;

  return (
    <ThemeProvider>
    <SafeAreaProvider>
      <AuthProvider>
        <Navigator />
      </AuthProvider>
    </SafeAreaProvider>
    </ThemeProvider>
  );
}

// Waits for a stored connected sign-in to be checked before the first screen shows.
function Navigator() {
  const colors = useColors();
  const reduced = useReducedMotion();
  const { restoring } = useAuth();

  if (restoring) return <LaunchScreen />;

  return (
    <AppLockProvider>
      <PreviewProvider>
        <StatusBar style={colors.scheme === "dark" ? "light" : "dark"} />
        <Stack
          screenOptions={{
            animation: reduced ? "none" : "default",
            headerStyle: { backgroundColor: colors.ivory },
            headerTintColor: colors.ink,
            headerTitleStyle: { fontFamily: fonts.headingBold },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.ivory },
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="(preview)" options={{ headerShown: false }} />
          <Stack.Screen name="receipt" options={{ title: "Receipt" }} />
          <Stack.Screen name="shield" options={{ title: "Shield" }} />
          <Stack.Screen name="send" options={{ title: "Send money" }} />
          <Stack.Screen name="bills" options={{ title: "Pay bills" }} />
          <Stack.Screen name="receive" options={{ title: "Receive money" }} />
          <Stack.Screen name="scan" options={{ title: "Scan a QR code" }} />
          <Stack.Screen name="transfer-receipt" options={{ title: "Receipt" }} />
          <Stack.Screen name="recipients" options={{ title: "Saved recipients" }} />
          <Stack.Screen name="loans" options={{ title: "Loans" }} />
          <Stack.Screen name="verify" options={{ title: "Verify" }} />
          <Stack.Screen name="inbox" options={{ title: "Inbox" }} />
          <Stack.Screen name="security" options={{ title: "Security" }} />
          <Stack.Screen name="sign-in" options={{ title: "Sign in" }} />
          <Stack.Screen name="create-account" options={{ title: "Create account" }} />
          <Stack.Screen name="session-ended" options={{ headerShown: false, gestureEnabled: false }} />
        </Stack>
        <LockOverlay />
      </PreviewProvider>
    </AppLockProvider>
  );
}
