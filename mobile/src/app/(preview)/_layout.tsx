import { Tabs } from "expo-router";
import { Text, useWindowDimensions, type ColorValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, type IconName } from "@/components/ui/Icon";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { colors, fonts } from "@/theme";

// Tab labels grow with the phone's font size up to a limit, then shrink to fit, so they stay whole.
// TalkBack still reads the full name.
const LABEL_MAX_SCALE = 1.3;

const tab = (title: string, icon: IconName) => ({
  title,
  tabBarAccessibilityLabel: title,
  tabBarIcon: ({ color }: { color: ColorValue }) => <Icon name={icon} color={color} />,
  tabBarLabel: ({ color }: { color: ColorValue }) => (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.75}
      maxFontSizeMultiplier={LABEL_MAX_SCALE}
      style={{ color, fontFamily: fonts.bodyMedium, fontSize: 12, lineHeight: 16 }}
    >
      {title}
    </Text>
  ),
});

// Five tabs with real local content. Back from any tab returns to Home, then to Welcome. No staff tab.
export default function PreviewTabs() {
  const reduced = useReducedMotion();
  const { session } = useAuth();
  const insets = useSafeAreaInsets();
  // The bar grows with the phone's text size so labels are never clipped: icon, label line, padding.
  const { fontScale } = useWindowDimensions();
  const barHeight = Math.ceil(36 + 20 * Math.min(Math.max(1, fontScale), LABEL_MAX_SCALE) + 16) + insets.bottom;
  return (
    <Tabs
      backBehavior="firstRoute"
      screenOptions={{
        animation: reduced ? "none" : "fade",
        headerStyle: { backgroundColor: colors.ivory },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fonts.headingBold },
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: colors.ivory },
        tabBarActiveTintColor: colors.emerald,
        tabBarInactiveTintColor: colors.muted,
        tabBarActiveBackgroundColor: "#EAF7C8",
        tabBarItemStyle: { minHeight: 48, paddingTop: 6, paddingBottom: 6 },
        tabBarStyle: {
          backgroundColor: colors.white,
          borderTopColor: colors.line,
          height: barHeight,
          paddingBottom: insets.bottom,
        },
      }}
    >
      <Tabs.Screen name="home" options={{ ...tab("Home", "home"), headerShown: false }} />
      <Tabs.Screen name="payments" options={session?.mode === "native" ? tab("Activity", "receipt") : tab("Payments", "send")} />
      <Tabs.Screen name="savings" options={tab("Savings", "save")} />
      <Tabs.Screen name="insights" options={tab("Insights", "chart")} />
      <Tabs.Screen name="profile" options={tab("Profile", "user")} />
    </Tabs>
  );
}
