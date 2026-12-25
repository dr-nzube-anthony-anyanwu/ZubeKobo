import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { Share, StyleSheet, View } from "react-native";

import { FormAlert } from "@/components/FormAlert";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { components } from "@/lib/api/openapi.d.ts";
import { useAuth } from "@/lib/auth/AuthProvider";
import { SessionEnded, type AppSelf } from "@/lib/auth/native";
import { returnToStart } from "@/lib/auth/navigation";
import { statementCsv } from "@/lib/csv";
import { lagosMonth, lagosTime, monthLabel, monthRange, shiftMonth } from "@/lib/records";
import { buzz } from "@/lib/useAction";
import { space } from "@/theme";

type Period = components["schemas"]["StatementPeriod"];

// M8.8: the web's statement download, from the phone. Pick a month (this one and up to 12 back), and the
// app asks Java for that period, builds the same spreadsheet-safe CSV as the web (it says it is simulated,
// keeps the account number's leading zero and leaves out internal references), and opens Android's share
// sheet. The file lives only in the app's cache and is deleted after sharing.
export function ShareStatement() {
  const { native, setSession } = useAuth();
  const thisMonth = lagosMonth();
  const [month, setMonth] = useState(thisMonth);
  const [busy, setBusy] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const earliest = shiftMonth(thisMonth, -12);

  const share = async () => {
    if (!native || busy) return;
    setBusy(true);
    setAlert(null);
    setDone(null);
    let file: File | null = null;
    try {
      const { from, to } = monthRange(month);
      const [period, self] = await Promise.all([native.get<Period>("/statement/period", { from, to }), native.get<AppSelf>("/me")]);
      const csv = statementCsv(period, self.wallet.accountNumber, lagosTime);
      const name = `zubekobo-statement-${period.from}-to-${period.to}.csv`;
      if (await Sharing.isAvailableAsync()) {
        file = new File(Paths.cache, name);
        file.create({ overwrite: true });
        file.write(csv);
        await Sharing.shareAsync(file.uri, { mimeType: "text/csv", dialogTitle: "Share statement", UTI: "public.comma-separated-values-text" });
      } else {
        await Share.share({ title: name, message: csv });
      }
      buzz("success");
      setDone(`${monthLabel(month)} statement ready to share: ${period.lines.length} ${period.lines.length === 1 ? "line" : "lines"}.`);
    } catch (error) {
      if (error instanceof SessionEnded) {
        setSession(null);
        returnToStart("/session-ended");
        return;
      }
      setAlert("The statement could not be prepared. Check the USB connection and try again.");
    } finally {
      try {
        file?.delete();
      } catch {
        // The system clears the cache anyway.
      }
      setBusy(false);
    }
  };

  return (
    <Card style={styles.card}>
      <AppText variant="heading" accessibilityRole="header">
        Share statement
      </AppText>
      <AppText variant="small">A spreadsheet (CSV) of one month, the same file the website downloads. It says it is simulated.</AppText>
      <View style={styles.row}>
        <Button label="Earlier" tone="quiet" disabled={month <= earliest || busy} onPress={() => setMonth((m) => shiftMonth(m, -1))} hint="Previous month" />
        <AppText variant="strong" style={styles.month} accessibilityLiveRegion="polite">
          {monthLabel(month)}
        </AppText>
        <Button label="Later" tone="quiet" disabled={month >= thisMonth || busy} onPress={() => setMonth((m) => shiftMonth(m, 1))} hint="Next month" />
      </View>
      <FormAlert message={alert} />
      {done ? (
        <AppText variant="small" accessibilityLiveRegion="polite">
          {done}
        </AppText>
      ) : null}
      <Button label={busy ? "Preparing…" : "Share statement"} icon="receipt" disabled={busy} onPress={() => void share()} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm + 4 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  month: { flex: 1, textAlign: "center" },
});
