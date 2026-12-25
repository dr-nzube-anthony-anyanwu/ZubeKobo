import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { FormAlert } from "@/components/FormAlert";
import { DetailRow, PinApproval } from "@/components/PinApproval";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Screen } from "@/components/ui/Screen";
import type { NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { groupAccountNumber } from "@/lib/money";
import { normalizeAccountNumber, type BeneficiaryList } from "@/lib/pay";
import { UNCERTAIN_TEXT, useAction } from "@/lib/useAction";
import { space, useColors, useStyles, type Palette } from "@/theme";

const loadRecipients = (client: NativeAuth) => client.get<BeneficiaryList>("/beneficiaries");

// M8.5: saved recipients, as on the web. Saving a trusted recipient needs its own PIN approval (it never
// authorizes a payment); removing one does not. Java resolves the name; the app never guesses it.
export function RecipientsScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const read = useConnectedRead(loadRecipients);
  const action = useAction();
  const [number, setNumber] = useState("");
  const [nickname, setNickname] = useState("");
  const [errors, setErrors] = useState<{ number?: string; nickname?: string }>({});
  const [approving, setApproving] = useState<{ accountNumber: string; nickname: string } | null>(null);
  const [alert, setAlert] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const start = () => {
    const accountNumber = normalizeAccountNumber(number);
    const name = nickname.trim();
    const found = {
      number: accountNumber ? undefined : "Enter the 10-digit ZubeKobo account number.",
      nickname: name.length >= 1 && name.length <= 40 ? undefined : "Enter a nickname of up to 40 characters.",
    };
    setErrors(found);
    if (found.number || found.nickname || !accountNumber) return;
    setAlert(null);
    setDone(null);
    setApproving({ accountNumber, nickname: name });
  };

  const save = async (pin: string) => {
    if (!approving) return;
    const outcome = await action.run("/beneficiaries", { ...approving, pin }, {
      subject: `recipient:${approving.accountNumber}:${approving.nickname}`,
      fallback: "We couldn’t save that recipient. Check the number and try again.",
    });
    if (outcome.kind === "ok") {
      setApproving(null);
      setNumber("");
      setNickname("");
      setDone(`Saved ${approving.nickname}.`);
      read.reload();
    } else if (outcome.kind === "failed" && outcome.text.startsWith("We couldn’t find")) {
      setAlert("We couldn’t confirm this ZubeKobo account. Check the number and try again.");
    } else {
      setAlert(outcome.kind === "uncertain" ? UNCERTAIN_TEXT : outcome.text);
    }
  };

  const remove = async (id: string, name: string) => {
    const outcome = await action.run(`/beneficiaries/${id}/remove`, undefined);
    setDone(outcome.kind === "ok" ? `Removed ${name}.` : null);
    if (outcome.kind !== "ok") setAlert(outcome.kind === "uncertain" ? "We didn’t hear back. Pull down to check." : outcome.text);
    read.reload();
  };

  const items = read.data?.items ?? [];
  return (
    <Screen onRefresh={read.reload} refreshing={read.status === "loading"}>
      <AppText variant="title" accessibilityRole="header">
        Saved recipients
      </AppText>
      <AppText variant="small">Save people you pay often. Saving one needs your PIN; it never sends money by itself.</AppText>
      {done ? (
        <AppText variant="strong" style={{ color: colors.emerald }} accessibilityLiveRegion="polite">
          {done}
        </AppText>
      ) : null}
      {items.length ? (
        <Card style={styles.list}>
          {items.map((r) => (
            <View key={r.id} style={styles.row}>
              <View style={styles.text} accessible accessibilityLabel={`${r.nickname}, ${r.name}${r.accountNumber ? `, account ${r.accountNumber.split("").join(" ")}` : ", unavailable"}`}>
                <AppText variant="strong">{r.nickname}</AppText>
                <AppText variant="small">
                  {r.name} · {r.accountNumber ? groupAccountNumber(r.accountNumber) : "unavailable"}
                </AppText>
              </View>
              <Button label={`Remove`} tone="quiet" hint={`Remove ${r.nickname}`} disabled={action.busy} onPress={() => void remove(r.id, r.nickname)} />
            </View>
          ))}
        </Card>
      ) : read.status === "ready" ? (
        <AppText variant="small">No saved recipients yet.</AppText>
      ) : null}

      {approving ? (
        <PinApproval
          title={`Save ${approving.nickname}?`}
          alert={alert}
          busy={action.busy}
          retry={false}
          approveLabel="Approve and save"
          onApprove={(pin) => void save(pin)}
          onCancel={() => {
            setApproving(null);
            setAlert(null);
          }}
        >
          <DetailRow label="Account number" value={groupAccountNumber(approving.accountNumber)} mono />
          <DetailRow label="Nickname" value={approving.nickname} />
        </PinApproval>
      ) : (
        <Card style={styles.list}>
          <AppText variant="heading">Add a recipient</AppText>
          <Field label="ZubeKobo account number" value={number} onChangeText={setNumber} error={errors.number} keyboardType="number-pad" inputMode="numeric" maxLength={16} placeholder="080 462 5193" />
          <Field label="Nickname" hint="Only you see it, for example “Kemi (sister)”." value={nickname} onChangeText={setNickname} error={errors.nickname} maxLength={40} />
          <FormAlert message={alert} />
          <Button label="Continue" icon="arrowRight" onPress={start} />
        </Card>
      )}
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  list: { gap: space.sm },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  text: { flex: 1 },
});
