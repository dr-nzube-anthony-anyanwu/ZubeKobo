import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import type { NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { formatKobo, spokenKobo } from "@/lib/money";
import type { TransferReceipt } from "@/lib/pay";
import { lagosTime } from "@/lib/records";
import { space, TOUCH, useColors } from "@/theme";

const loadTransfers = (client: NativeAuth) => client.get<{ items: TransferReceipt[]; nextCursor?: string | null }>("/payments", { limit: "8" });

const words: Record<string, string> = { POSTED: "Sent", HELD: "Held for a check", DECLINED: "Declined", REJECTED: "Not sent", CANCELLED: "Cancelled" };

// M8.5: the latest transfers, each opening its receipt (as the web's Send page lists them).
export function RecentTransfers() {
  const colors = useColors();
  const read = useConnectedRead(loadTransfers);
  const items = read.data?.items ?? [];
  if (!items.length) return null;
  return (
    <Card style={styles.card}>
      <AppText variant="heading" accessibilityRole="header">
        Recent transfers
      </AppText>
      {items.map((t) => {
        const out = t.direction === "OUT";
        const state = out ? (words[t.state] ?? t.state) : "Received";
        return (
          <Pressable
            key={t.id}
            onPress={() => router.push({ pathname: "/transfer-receipt", params: { id: t.id } })}
            accessibilityRole="button"
            accessibilityLabel={`${out ? "To" : "From"} ${t.counterparty}, ${spokenKobo(t.amountKobo)}, ${state}, ${lagosTime(t.at)}. Open receipt`}
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
          >
            <Icon name={out ? "send" : "arrowDown"} size={20} color={colors.emerald} />
            <View style={styles.text}>
              <AppText variant="strong" numberOfLines={1}>
                {out ? "To" : "From"} {t.counterparty}
              </AppText>
              <AppText variant="small">
                {state} · {lagosTime(t.at)}
              </AppText>
            </View>
            <AppText variant="amount" style={{ color: out && t.state === "POSTED" ? colors.ink : out ? colors.warning : colors.emerald }}>
              {out ? (t.state === "POSTED" ? "−" : "") : "+"}
              {formatKobo(t.amountKobo)}
            </AppText>
          </Pressable>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.xs },
  row: { minHeight: TOUCH + 8, flexDirection: "row", alignItems: "center", gap: space.sm + 4, paddingVertical: space.xs },
  text: { flex: 1 },
});
