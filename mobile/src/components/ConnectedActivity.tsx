import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { ActivityRow } from "@/components/ActivityRow";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useAuth } from "@/lib/auth/AuthProvider";
import { SessionEnded, type NativeAuth, type StatementPage } from "@/lib/auth/native";
import { returnToStart } from "@/lib/auth/navigation";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { lineView, type StatementLine } from "@/lib/records";
import { space, useColors } from "@/theme";

const latestFive = (c: NativeAuth) => c.get<StatementPage>("/statement", { limit: "5" });
const firstPage = (c: NativeAuth) => c.get<StatementPage>("/statement", { limit: "20" });

// The customer's own statement lines from Java, newest first. Home shows five; the Activity tab pages on.
export function ConnectedActivity({ compact = false }: { compact?: boolean }) {
  const colors = useColors();
  const { native, setSession } = useAuth();
  const read = useConnectedRead(compact ? latestFive : firstPage);
  const [older, setOlder] = useState<{ items: StatementLine[]; cursor: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const items = [...(read.data?.items ?? []), ...(older?.items ?? [])];
  const cursor = older ? older.cursor : (read.data?.nextCursor ?? null);

  const showOlder = async () => {
    if (!native || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await native.get<StatementPage>("/statement", { limit: "20", cursor });
      setOlder((o) => ({ items: [...(o?.items ?? []), ...page.items], cursor: page.nextCursor }));
    } catch (error) {
      if (error instanceof SessionEnded) {
        setSession(null);
        returnToStart("/session-ended");
      }
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <Card>
      <AppText variant="heading" accessibilityRole="header">
        {compact ? "Recent activity" : "Your activity"}
      </AppText>
      {read.status === "loading" && !read.data ? (
        <View style={styles.row} accessible accessibilityLabel="Loading your activity">
          <ActivityIndicator color={colors.emerald} />
          <AppText variant="small">Loading your activity…</AppText>
        </View>
      ) : null}
      {read.status === "error" && !read.data ? (
        <>
          <AppText variant="small" style={{ color: colors.warning }}>
            Your activity could not load. Check the USB connection and that ZubeKobo is running.
          </AppText>
          <Button label="Retry" tone="quiet" onPress={read.reload} />
        </>
      ) : null}
      {read.data && items.length === 0 ? <AppText variant="small">No activity yet.</AppText> : null}
      {items.map((line) => {
        const v = lineView(line);
        return <ActivityRow key={line.id} icon={v.icon} title={v.title} detail={v.detail} amountKobo={v.amountKobo} hidden={false} pending={v.pending} />;
      })}
      {!compact && cursor ? (
        <Button label={loadingMore ? "Loading…" : "Show older activity"} tone="quiet" disabled={loadingMore} onPress={showOlder} />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", alignItems: "center", gap: space.sm + 4 } });
