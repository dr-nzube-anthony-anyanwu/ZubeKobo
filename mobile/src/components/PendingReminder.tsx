import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { PendingPayment } from "@/lib/pay";
import { formatKobo, spokenKobo } from "@/lib/money";
import { space, useColors } from "@/theme";

type Props = {
  pending: PendingPayment;
  /** Retry here (this screen handles this kind of payment). */
  onRetry?: () => void;
  onForget: () => void;
};

// A confirmation was sent but no answer came back. Until it is settled, no new payment is offered,
// so the reminder (and the key that makes a retry safe) is never replaced.
export function PendingReminder({ pending, onRetry, onForget }: Props) {
  const colors = useColors();
  const what = pending.kind === "transfer" ? "transfer" : "bill payment";
  return (
    <Card tone="warning" accessibilityLiveRegion="polite" style={styles.card}>
      <AppText variant="heading" style={{ color: colors.warning }} accessibilityRole="header">
        Check your last payment
      </AppText>
      <View accessible accessibilityLabel={`We did not get an answer about the ${what} of ${spokenKobo(pending.amountKobo)} to ${pending.payee}.`}>
        <AppText style={{ color: colors.ink }}>
          We didn’t get an answer about the {what} of {formatKobo(pending.amountKobo)} to {pending.payee}. It may or may not have gone through.
        </AppText>
      </View>
      <AppText variant="small" style={{ color: colors.ink }}>
        Retrying is safe: it repeats the same request and will not pay twice. Or check Activity first.
      </AppText>
      {onRetry ? (
        <Button label="Retry with my PIN" icon="arrowRight" onPress={onRetry} />
      ) : (
        <Button
          label={pending.kind === "transfer" ? "Open Send money" : "Open Pay bills"}
          icon="arrowRight"
          onPress={() => router.replace(pending.kind === "transfer" ? "/send" : "/bills")}
        />
      )}
      <Button label="Check Activity" tone="secondary" icon="receipt" onPress={() => router.navigate("/payments")} />
      <Button label="I’ve checked. Forget this reminder" tone="quiet" onPress={onForget} />
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: space.sm + 4 } });
