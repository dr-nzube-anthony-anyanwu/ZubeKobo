import { router } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Screen } from "@/components/ui/Screen";
import type { components } from "@/lib/api/openapi.d.ts";
import { useAuth } from "@/lib/auth/AuthProvider";
import type { NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { describe, type Message } from "@/lib/messages";
import { lagosTime } from "@/lib/records";
import { space, TOUCH, useColors, useStyles, type Palette } from "@/theme";

type Inbox = components["schemas"]["Inbox"];
const loadInbox = (c: NativeAuth) => c.get<Inbox>("/inbox");

// M8.5: the inbox, as on the web: money received, bills, Verify decisions, security alerts and loan
// reminders. Opening a message marks it read and goes where it points.
export function InboxScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { native } = useAuth();
  const read = useConnectedRead(loadInbox);
  const inbox = read.data;

  const open = (m: Message) => {
    const target = describe(m).href;
    if (m.id && !m.read) void native?.post(`/inbox/${m.id}/read`, undefined).catch(() => null);
    router.navigate(target as "/home");
  };

  return (
    <Screen onRefresh={read.reload} refreshing={read.status === "loading" && !!inbox}>
      <View style={styles.head}>
        <AppText variant="title" accessibilityRole="header" style={styles.flex}>
          Inbox
        </AppText>
        {inbox && inbox.unread > 0 ? (
          <Button
            label="Mark all read"
            tone="quiet"
            onPress={() => void native?.post("/inbox/read-all", undefined).then(() => read.reload())}
          />
        ) : null}
      </View>
      {!inbox ? (
        read.status === "error" ? (
          <Card tone="warning">
            <AppText style={{ color: colors.ink }}>Your inbox could not load.</AppText>
            <Button label="Retry" onPress={read.reload} />
          </Card>
        ) : (
          <ActivityIndicator color={colors.emerald} />
        )
      ) : (
        <>
          {inbox.reminders.map((m, i) => (
            <Row key={`r${i}`} message={m} onPress={() => open(m)} reminder />
          ))}
          {inbox.items.length ? (
            <Card style={styles.list}>
              {inbox.items.map((m, i) => (
                <Row key={m.id ?? i} message={m} onPress={() => open(m)} />
              ))}
            </Card>
          ) : (
            <AppText variant="small">Nothing here yet. Money received, bills, Verify decisions and security alerts appear here.</AppText>
          )}
        </>
      )}
    </Screen>
  );
}

function Row({ message: m, onPress, reminder }: { message: Message; onPress: () => void; reminder?: boolean }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const d = describe(m);
  const unread = !m.read && !reminder;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? "Unread. " : ""}${d.text}. ${lagosTime(m.at)}`}
      style={({ pressed }) => [styles.row, reminder && styles.reminder, pressed && { opacity: 0.8 }]}
    >
      <Icon name={d.icon} size={22} color={reminder ? colors.warning : colors.emerald} />
      <View style={styles.flex}>
        <AppText variant={unread ? "strong" : "body"}>{d.text}</AppText>
        <AppText variant="small">{lagosTime(m.at)}</AppText>
      </View>
      {unread ? <View style={styles.dot} /> : null}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: space.sm },
  flex: { flex: 1 },
  list: { gap: 0, paddingVertical: space.xs },
  row: { minHeight: TOUCH + 8, flexDirection: "row", alignItems: "center", gap: space.sm + 4, paddingVertical: space.sm },
  reminder: { backgroundColor: colors.warningBg, borderRadius: 16, paddingHorizontal: space.md, borderWidth: 1, borderColor: colors.warningLine },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.leaf },
});
