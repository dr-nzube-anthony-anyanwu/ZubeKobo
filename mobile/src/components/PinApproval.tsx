import { usePreventScreenCapture } from "expo-screen-capture";
import { useState, type ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";

import { FormAlert } from "@/components/FormAlert";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { PIN_SHAPE } from "@/lib/pay";
import { space, useColors, useStyles, type Palette } from "@/theme";

// Blocks screenshots and the recent-apps preview while a PIN can be typed (Android). Not on web.
export const NoScreenshots = Platform.OS === "web" ? () => null : function NoScreenshots() {
  usePreventScreenCapture();
  return null;
};

type Props = {
  title: string;
  /** The review rows: what is paid, to whom, the fee and the total. */
  children: ReactNode;
  alert: string | null;
  busy: boolean;
  /** Repeating a confirmation whose answer was lost: the same request, which cannot pay twice. */
  retry: boolean;
  approveLabel: string;
  onApprove: (pin: string) => void;
  onCancel: () => void;
};

/**
 * The review and the transaction PIN. The PIN lives only in this component's state, leaves it the
 * moment Approve is pressed and is never stored, logged or shown unless the person asks.
 */
export function PinApproval({ title, children, alert, busy, retry, approveLabel, onApprove, onCancel }: Props) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | undefined>();

  const submit = () => {
    if (busy) return;
    if (!PIN_SHAPE.test(pin)) {
      setError("Enter your six-digit PIN.");
      return;
    }
    setError(undefined);
    const entered = pin;
    setPin("");
    onApprove(entered);
  };

  return (
    <Card style={styles.card}>
      <NoScreenshots />
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      {retry ? (
        <AppText variant="small" style={{ color: colors.ink }}>
          This repeats the same request with your PIN. It will not pay twice.
        </AppText>
      ) : (
        <AppText variant="small">Check the details, then approve with your transaction PIN.</AppText>
      )}
      <View style={styles.rows}>{children}</View>
      <Field
        label="Transaction PIN"
        hint="Six digits. It approves only this payment."
        secret
        value={pin}
        onChangeText={(text) => setPin(text.replace(/[^0-9]/g, "").slice(0, 6))}
        error={error}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={6}
        autoComplete="off"
        importantForAutofill="no"
        textContentType="none"
        contextMenuHidden
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      <FormAlert message={alert} />
      <Button label={busy ? "Sending…" : approveLabel} icon="check" disabled={busy} onPress={submit} />
      <Button label="Cancel" tone="quiet" disabled={busy} onPress={onCancel} />
    </Card>
  );
}

/** One line of a review or receipt: a label and its value, read together by TalkBack. */
export function DetailRow({ label, value, spoken, mono }: { label: string; value: string; spoken?: string; mono?: boolean }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${spoken ?? value}`}>
      <AppText variant="label">{label}</AppText>
      <AppText variant={mono ? "mono" : "strong"} style={styles.value}>
        {value}
      </AppText>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  card: { gap: space.md },
  rows: { backgroundColor: colors.raised, borderRadius: 16, paddingHorizontal: space.md, paddingVertical: space.xs },
  row: { paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, gap: 2 },
  value: { flexShrink: 1 },
});
