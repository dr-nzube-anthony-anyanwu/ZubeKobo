import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { ActionTile } from "@/components/ActionTile";
import { ActivityRow } from "@/components/ActivityRow";
import { BalanceCard } from "@/components/BalanceCard";
import { ConnectedActivity } from "@/components/ConnectedActivity";
import { ConnectedWallet } from "@/components/ConnectedWallet";
import { FixtureGate } from "@/components/FixtureGate";
import { AppText } from "@/components/ui/AppText";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Screen } from "@/components/ui/Screen";
import { usePreview } from "@/fixtures/PreviewProvider";
import { useAuth } from "@/lib/auth/AuthProvider";
import { allocationInsight, previewTransfer, sampleActivity, sampleWallet } from "@/fixtures/story";
import { colors, space, TOUCH } from "@/theme";

const activityIcon = { credit: "arrowDown", bill: "bolt", saving: "laptop" } as const;

export function HomeScreen() {
  const { state, totals } = usePreview();
  const { session } = useAuth();
  return (
    <Screen edges={["top", "left", "right"]}>
      <View>
        <AppText variant="title" accessibilityRole="header">
          Hi, {session ? session.displayName : sampleWallet.name}
        </AppText>
        <AppText variant="small">
          {session?.mode === "native"
            ? "Your ZubeKobo wallet. Fictional money only."
            : session
              ? "Practice sign-in · sample wallet. No real money moves."
              : "Sample funds. No real money moves."}
        </AppText>
      </View>

      {session?.mode === "native" ? (
        <>
          <ConnectedWallet />
          <View style={styles.actions}>
            <ActionTile label="Send money" icon="send" onPress={() => router.push("/send")} />
            <ActionTile label="Pay bills" icon="bolt" onPress={() => router.push("/bills")} />
            <ActionTile label="Activity" icon="receipt" onPress={() => router.navigate("/payments")} />
            <ActionTile label="Savings" icon="save" onPress={() => router.navigate("/savings")} />
          </View>
          <ConnectedActivity compact />
        </>
      ) : (
      <FixtureGate>
        <BalanceCard />

        <View style={styles.actions}>
          <ActionTile label="Send" icon="send" onPress={() => router.navigate("/payments")} />
          <ActionTile label="Receipt" icon="receipt" onPress={() => router.navigate("/receipt")} />
          <ActionTile label="Savings" icon="save" onPress={() => router.navigate("/savings")} />
          <ActionTile label="Insights" icon="chart" onPress={() => router.navigate("/insights")} />
        </View>

        <Pressable
          onPress={() => router.navigate("/insights")}
          accessibilityRole="button"
          accessibilityLabel={`Insight: ${allocationInsight.heading}. Read more`}
          android_ripple={{ color: colors.line }}
          style={styles.insight}
        >
          <Icon name="chart" color={colors.emerald} />
          <AppText variant="strong" style={styles.flex}>
            {allocationInsight.heading}
          </AppText>
          <Icon name="arrowRight" size={18} color={colors.muted} />
        </Pressable>

        <Card>
          <AppText variant="heading" accessibilityRole="header">
            Recent activity
          </AppText>
          {totals.heldKobo > 0 ? (
            <ActivityRow
              icon="shield"
              title={`To ${previewTransfer.recipient}`}
              detail="Held for review · not sent"
              amountKobo={-totals.heldKobo}
              hidden={state.hidden}
              pending
            />
          ) : null}
          {sampleActivity.map((item) => (
            <ActivityRow
              key={item.id}
              icon={activityIcon[item.kind]}
              title={item.title}
              detail={item.detail}
              amountKobo={item.amountKobo}
              hidden={state.hidden}
              onPress={item.kind === "bill" ? () => router.navigate("/receipt") : undefined}
            />
          ))}
        </Card>
      </FixtureGate>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm + 4 },
  insight: {
    minHeight: TOUCH + 8,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm + 4,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    backgroundColor: "#EAF7C8",
    borderRadius: 18,
    overflow: "hidden",
  },
  flex: { flex: 1 },
});
