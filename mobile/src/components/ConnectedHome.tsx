import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { ActionTile } from "@/components/ActionTile";
import { ConnectedActivity } from "@/components/ConnectedActivity";
import { ConnectedWallet } from "@/components/ConnectedWallet";
import { HoldsCard } from "@/components/HoldsCard";
import { AppText } from "@/components/ui/AppText";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Screen } from "@/components/ui/Screen";
import type { components } from "@/lib/api/openapi.d.ts";
import { useAuth } from "@/lib/auth/AuthProvider";
import type { Insights, NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { radius, space, TOUCH, useColors, useStyles, type Palette } from "@/theme";

type Inbox = components["schemas"]["Inbox"];
const loadUnread = (c: NativeAuth) => c.get<Inbox>("/inbox").then((i) => i.unread);
const loadInsight = (c: NativeAuth) => c.get<Insights>("/insights");

// M8.6: the connected Home, as the research suggested and the web dashboard does: greeting, avatar and
// inbox bell, the wallet (hide, copy), six shortcuts, Shield checks, the month's insight and recent
// activity. Pull down to load everything again.
export function ConnectedHome() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { session } = useAuth();
  const [round, setRound] = useState(0);
  const name = session?.displayName ?? "";
  return (
    <Screen edges={["top", "left", "right"]} onRefresh={() => setRound((r) => r + 1)}>
      <View style={styles.header}>
        <View style={styles.avatar} accessible accessibilityLabel={`Profile, ${name}`}>
          <AppText variant="strong" style={{ color: colors.onLime }}>
            {name.trim().charAt(0).toUpperCase() || "Z"}
          </AppText>
        </View>
        <View style={styles.flex}>
          <AppText variant="title" accessibilityRole="header" numberOfLines={1}>
            Hi, {name}
          </AppText>
          <AppText variant="small">Your ZubeKobo wallet. Fictional money only.</AppText>
        </View>
        <Bell key={`bell${round}`} />
      </View>
      <View key={`body${round}`} style={styles.body}>
        <ConnectedWallet />
        <View style={styles.actions}>
          <ActionTile label="Send money" icon="send" onPress={() => router.push("/send")} />
          <ActionTile label="Receive" icon="arrowDown" onPress={() => router.push("/receive")} />
          <ActionTile label="Pay bills" icon="bolt" onPress={() => router.push("/bills")} />
          <ActionTile label="Scan QR" icon="qr" onPress={() => router.push("/scan")} />
          <ActionTile label="Savings" icon="save" onPress={() => router.navigate("/savings")} />
          <ActionTile label="Loans" icon="loan" onPress={() => router.push("/loans")} />
        </View>
        <HoldsCard only="HELD" />
        <InsightCard />
        <ConnectedActivity compact />
      </View>
    </Screen>
  );
}

function Bell() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const read = useConnectedRead(loadUnread);
  const unread = read.data ?? 0;
  return (
    <Pressable
      onPress={() => router.push("/inbox")}
      accessibilityRole="button"
      accessibilityLabel={unread ? `Inbox, ${unread} unread` : "Inbox"}
      style={styles.bell}
    >
      <Icon name="bell" color={colors.emerald} />
      {unread ? (
        <View style={styles.badge}>
          <AppText variant="label" style={{ color: colors.onLime }} maxFontSizeMultiplier={1.2}>
            {unread > 9 ? "9+" : unread}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

function InsightCard() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const read = useConnectedRead(loadInsight);
  const summary = read.data?.summary;
  if (!summary?.text) return null;
  return (
    <Pressable onPress={() => router.navigate("/insights")} accessibilityRole="button" accessibilityHint="Opens Insights">
      <Card style={styles.insight}>
        <View style={styles.insightHead}>
          <Icon name="chart" color={colors.emerald} />
          <AppText variant="strong" style={styles.flex}>
            This month
          </AppText>
          <AppText variant="label">{summary.source === "MODEL" ? "Checked AI wording" : "ZubeKobo’s wording"}</AppText>
        </View>
        <AppText numberOfLines={4}>{summary.text}</AppText>
      </Card>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: space.sm + 4 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  bell: { minWidth: TOUCH, minHeight: TOUCH, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 4, right: 2, minWidth: 20, height: 20, paddingHorizontal: 4, borderRadius: 10, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center" },
  body: { gap: space.md },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm + 4 },
  insight: { gap: space.sm, borderRadius: radius.panel },
  insightHead: { flexDirection: "row", alignItems: "center", gap: space.sm },
});
