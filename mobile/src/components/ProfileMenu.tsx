import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/components/ui/iconNames";
import { useAppLock } from "@/lib/appLock";
import { space, TOUCH, useColors } from "@/theme";

const links: { label: string; detail: string; icon: IconName; href: Href }[] = [
  { label: "Verify", detail: "Your tier and limits", icon: "shield", href: "/verify" },
  { label: "Security", detail: "PIN, freeze, sessions", icon: "lock", href: "/security" },
  { label: "Inbox", detail: "Messages and alerts", icon: "bell", href: "/inbox" },
  { label: "Loans", detail: "Borrow and repay", icon: "loan", href: "/loans" },
  { label: "Saved recipients", detail: "People you pay often", icon: "user", href: "/recipients" },
  { label: "Receive money", detail: "Your account number and QR code", icon: "qr", href: "/receive" },
];

// M8.5–M8.6: Profile's links to the rest of the website's features, and the app lock setting.
export function ProfileMenu() {
  const colors = useColors();
  const lock = useAppLock();
  const [note, setNote] = useState<string | null>(null);
  return (
    <>
      <Card style={styles.card}>
        {links.map((l) => (
          <Pressable
            key={l.label}
            onPress={() => router.push(l.href)}
            accessibilityRole="button"
            accessibilityLabel={`${l.label}. ${l.detail}`}
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
          >
            <Icon name={l.icon} size={22} color={colors.emerald} />
            <View style={styles.flex}>
              <AppText variant="strong">{l.label}</AppText>
              <AppText variant="small">{l.detail}</AppText>
            </View>
            <Icon name="arrowRight" size={18} color={colors.muted} />
          </Pressable>
        ))}
      </Card>
      <Card style={styles.card}>
        <View style={styles.row}>
          <Icon name="lock" size={22} color={colors.emerald} />
          <View style={styles.flex}>
            <AppText variant="strong">App lock</AppText>
            <AppText variant="small">
              {lock.support.available
                ? "Ask for your fingerprint or face when the app opens, after a minute away or five minutes idle. It never approves a payment."
                : (lock.support.reason ?? "Checking this phone…")}
            </AppText>
          </View>
          <Switch
            value={lock.enabled}
            disabled={!lock.support.available}
            onValueChange={(on) =>
              void lock.setEnabled(on).then((ok) => setNote(ok ? (on ? "App lock is on." : "App lock is off.") : "App lock stayed off: the fingerprint check didn’t pass."))
            }
            accessibilityLabel="App lock"
            trackColor={{ true: colors.emerald, false: colors.line }}
            thumbColor={colors.white}
          />
        </View>
        {note ? (
          <AppText variant="small" accessibilityLiveRegion="polite">
            {note}
          </AppText>
        ) : null}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: 0, paddingVertical: space.sm },
  row: { minHeight: TOUCH + 8, flexDirection: "row", alignItems: "center", gap: space.sm + 4, paddingVertical: space.sm },
  flex: { flex: 1 },
});
