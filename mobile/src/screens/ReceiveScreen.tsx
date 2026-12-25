import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Share, StyleSheet, View } from "react-native";

import { QrCode } from "@/components/QrCode";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Screen } from "@/components/ui/Screen";
import type { AppSelf, NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { groupAccountNumber } from "@/lib/money";
import { accountQrPayload, shareText } from "@/lib/pay";
import { buzz } from "@/lib/useAction";
import { fonts, space, useColors, useStyles, type Palette } from "@/theme";

const loadSelf = (client: NativeAuth) => client.get<AppSelf>("/me");

// M8.5: receive money, as the web's Receive panel: the ten-digit account number, a QR code in the exact
// ZK1 format (number only: no name, amount or link), copy and share. Nothing here moves money.
export function ReceiveScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const read = useConnectedRead(loadSelf);
  const [copied, setCopied] = useState(false);
  const self = read.data;

  if (!self) {
    return (
      <Screen>
        <Card accessible accessibilityLabel="Loading your account number">
          <ActivityIndicator color={colors.emerald} />
        </Card>
      </Screen>
    );
  }
  const number = self.wallet.accountNumber;
  return (
    <Screen>
      <AppText variant="title" accessibilityRole="header">
        Receive money
      </AppText>
      <AppText variant="small">Share your account number or let someone scan your code in their ZubeKobo app. ZubeKobo accounts only.</AppText>
      <Card style={styles.card}>
        <AppText variant="strong">{self.displayName}</AppText>
        <View accessible accessibilityLabel={`Account number ${number.split("").join(" ")}`}>
          <AppText style={styles.number}>{groupAccountNumber(number)}</AppText>
        </View>
        <View style={styles.qr}>
          <QrCode text={accountQrPayload(number)} label={`QR code for ZubeKobo account ${groupAccountNumber(number)}`} size={220} />
        </View>
        <AppText variant="small" style={styles.center}>
          The code holds only your account number. The sender still checks your name before paying.
        </AppText>
      </Card>
      <Button
        label={copied ? "Copied" : "Copy account number"}
        icon="check"
        onPress={() => {
          void Clipboard.setStringAsync(number).then(() => {
            buzz("tap");
            setCopied(true);
          });
        }}
      />
      <Button
        label="Share details"
        tone="secondary"
        icon="arrowRight"
        onPress={() => void Share.share({ message: shareText(self.displayName, number) }).catch(() => {})}
      />
      <Button label="Scan someone’s code instead" tone="quiet" onPress={() => router.replace("/scan")} />
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  card: { alignItems: "center", gap: space.sm + 4 },
  number: { fontFamily: fonts.mono, fontSize: 24, lineHeight: 32, letterSpacing: 2, color: colors.ink },
  qr: { padding: space.sm, backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.line },
  center: { textAlign: "center" },
});
