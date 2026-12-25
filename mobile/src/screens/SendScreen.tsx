import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState, type ComponentRef } from "react";
import { Pressable, Share, StyleSheet, View, type TextInput } from "react-native";

import { FormAlert } from "@/components/FormAlert";
import { PendingReminder } from "@/components/PendingReminder";
import { DetailRow, PinApproval } from "@/components/PinApproval";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/lib/auth/AuthProvider";
import { SessionEnded, type AppSelf, type Limits, type NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { formatKobo, groupAccountNumber, spokenKobo } from "@/lib/money";
import {
  declineText,
  normalizeAccountNumber,
  reviewProblem,
  receiptText,
  toKobo,
  type BeneficiaryList,
  type PendingPayment,
  type TransferReceipt,
  type TransferReview,
} from "@/lib/pay";
import { forgetPending, pendingFor, usePayment } from "@/lib/usePayment";
import { radius, space, TOUCH, useColors, useStyles, type Palette } from "@/theme";

async function loadSendSide(client: NativeAuth) {
  const [self, limits, saved] = await Promise.all([
    client.get<AppSelf>("/me"),
    client.get<Limits>("/limits"),
    client.get<BeneficiaryList>("/beneficiaries").catch(() => ({ items: [] }) as BeneficiaryList),
  ]);
  return { self, limits, saved: saved.items };
}

type InputRef = ComponentRef<typeof TextInput>;

// M8.4: send money to another ZubeKobo account, approved with the transaction PIN. The same Java review,
// approval, Shield, limits and ledger as the web's Send page; the phone only collects and shows.
export function SendScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { native, session } = useAuth();
  const side = useConnectedRead(loadSendSide);
  const pay = usePayment<TransferReceipt>("transfer");
  // A scanned code (M8.5) arrives as ?number=; it only fills the field.
  const params = useLocalSearchParams<{ number?: string }>();
  const scanned = typeof params.number === "string" && /^[0-9]{10}$/.test(params.number) ? params.number : "";
  const [number, setNumber] = useState(scanned ? groupAccountNumber(scanned) : "");
  const [amount, setAmount] = useState("");
  const [errors, setErrors] = useState<{ number?: string; amount?: string }>({});
  const [reviewing, setReviewing] = useState(false);
  const [pending, setPending] = useState<PendingPayment | null>(null);
  // The review on screen, for its masked account (a resumed reminder has none).
  const [reviewed, setReviewed] = useState<TransferReview | null>(null);
  const amountRef = useRef<InputRef>(null);
  const username = session?.username;

  // The reminder of an unanswered confirmation is checked whenever the screen comes into view.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void pendingFor(username).then((p) => live && setPending(p));
      return () => {
        live = false;
      };
    }, [username]),
  );
  const refreshPending = () => void pendingFor(username).then(setPending);

  if (!native || session?.mode !== "native") {
    return (
      <Screen>
        <Card>
          <AppText variant="heading">Sending money needs connected mode</AppText>
          <AppText variant="small">The sample wallet only shows a story. Sign in with your ZubeKobo account to send money.</AppText>
        </Card>
      </Screen>
    );
  }

  const limits = side.data?.limits;
  const unverified = limits?.tier === "UNVERIFIED";

  const review = async () => {
    if (reviewing) return;
    const recipientAccountNumber = normalizeAccountNumber(number);
    const kobo = toKobo(amount);
    const found = {
      number: recipientAccountNumber ? undefined : "Enter the 10-digit ZubeKobo account number, for example 080 462 5193.",
      amount: kobo ? undefined : "Enter an amount in naira, with up to two decimal places.",
    };
    setErrors(found);
    if (found.number || found.amount || !recipientAccountNumber || !kobo) {
      pay.setAlert("Please check the highlighted fields.");
      return;
    }
    setReviewing(true);
    pay.setAlert(null);
    try {
      const answer = await native.post("/transfer-intents", { recipientAccountNumber, amountKobo: kobo });
      if (answer.status !== 201) {
        pay.setAlert(reviewProblem(answer.status, answer.body, "transfer"));
        return;
      }
      const r = answer.body as TransferReview;
      pay.review({ intentId: r.intentId, amountKobo: r.amountKobo, feeKobo: r.feeKobo, payee: r.recipientName });
      setReviewed(r);
    } catch (error) {
      if (error instanceof SessionEnded) pay.ended();
    } finally {
      setReviewing(false);
    }
  };

  const step = pay.step;

  return (
    <Screen>
      {pending && step.kind !== "approve" && step.kind !== "uncertain" ? (
        <PendingReminder
          pending={pending}
          onRetry={pending.kind === "transfer" ? () => pay.resume(pending) : undefined}
          onForget={() => void forgetPending().then(() => setPending(null))}
        />
      ) : null}

      {step.kind === "form" && !pending ? (
        <>
          <View>
            <AppText variant="title" accessibilityRole="header">
              Send money
            </AppText>
            <AppText variant="small">Check the name before you send. ZubeKobo accounts only.</AppText>
          </View>
          {side.data ? (
            <Card accessible accessibilityLabel={`Available ${spokenKobo(side.data.self.wallet.availableKobo)}. You can send ${spokenKobo(side.data.limits.remainingKobo)} more today.`}>
              <AppText variant="label">Available now</AppText>
              <AppText variant="amount" style={styles.big}>
                {formatKobo(side.data.self.wallet.availableKobo)}
              </AppText>
              <AppText variant="small">
                {formatKobo(side.data.limits.remainingKobo)} left to send today · up to {formatKobo(side.data.limits.perPaymentKobo)} per payment
              </AppText>
            </Card>
          ) : null}
          {unverified ? (
            <Card tone="warning">
              <AppText variant="strong">Finish setup on the website to start sending money.</AppText>
              <AppText variant="small" style={{ color: colors.ink }}>It takes a minute with sample details. We don’t need a real ID.</AppText>
            </Card>
          ) : null}
          {side.data && side.data.saved.some((r) => r.accountNumber) ? (
            <View style={styles.saved}>
              <AppText variant="strong">Saved recipients</AppText>
              <View style={styles.chips}>
                {side.data.saved.map((r) =>
                  r.accountNumber ? (
                    <Pressable
                      key={r.id}
                      onPress={() => {
                        setNumber(groupAccountNumber(r.accountNumber!));
                        amountRef.current?.focus();
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`${r.nickname}, ${r.name}. Fill in their account number`}
                      style={({ pressed }) => [styles.chip, normalizeAccountNumber(number) === r.accountNumber && styles.chipOn, pressed && { opacity: 0.85 }]}
                    >
                      <Icon name="user" size={18} color={colors.emerald} />
                      <AppText variant="strong">{r.nickname}</AppText>
                    </Pressable>
                  ) : null,
                )}
              </View>
            </View>
          ) : null}
          <Button label="Scan a QR code" icon="qr" tone="quiet" onPress={() => router.push("/scan")} />
          <Field
            label="ZubeKobo account number"
            hint="Ask them for their 10-digit account number."
            value={number}
            onChangeText={setNumber}
            error={errors.number}
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={16}
            autoComplete="off"
            autoCorrect={false}
            placeholder="080 462 5193"
            returnKeyType="next"
            onSubmitEditing={() => amountRef.current?.focus()}
            submitBehavior="submit"
          />
          <Field
            ref={amountRef}
            label="Amount (₦)"
            hint="Naira, with up to two decimal places. No fee."
            value={amount}
            onChangeText={setAmount}
            error={errors.amount}
            keyboardType="decimal-pad"
            inputMode="decimal"
            maxLength={16}
            placeholder="5,000"
            returnKeyType="go"
            onSubmitEditing={review}
          />
          <FormAlert message={pay.alert} />
          <Button label={reviewing ? "Checking…" : "Review transfer"} icon="arrowRight" disabled={reviewing} onPress={review} />
          <AppText variant="small">Nothing is sent until you approve it with your PIN on the next step.</AppText>
        </>
      ) : null}

      {step.kind === "approve" ? (
        <PinApproval
          title={step.retry ? "Retry this transfer?" : `Send ${formatKobo(step.review.amountKobo)} to ${step.review.payee}?`}
          alert={pay.alert}
          busy={pay.busy}
          retry={step.retry}
          approveLabel={step.retry ? "Retry with PIN" : "Approve and send"}
          onApprove={(pin) =>
            void pay.confirm(step.review, pin).then(() => {
              side.reload();
              refreshPending();
            })
          }
          onCancel={() => {
            pay.backToForm();
            refreshPending();
          }}
        >
          <DetailRow label="Amount" value={formatKobo(step.review.amountKobo)} spoken={spokenKobo(step.review.amountKobo)} />
          <DetailRow label="To" value={step.review.payee} />
          {reviewed && reviewed.intentId === step.review.intentId ? <DetailRow label="Account" value={reviewed.recipientReference} mono /> : null}
          <DetailRow label="Fee" value={formatKobo(step.review.feeKobo)} spoken={spokenKobo(step.review.feeKobo)} />
          <DetailRow
            label="Total"
            value={formatKobo(step.review.amountKobo + step.review.feeKobo)}
            spoken={spokenKobo(step.review.amountKobo + step.review.feeKobo)}
          />
        </PinApproval>
      ) : null}

      {step.kind === "uncertain" ? (
        <Card tone="warning" accessibilityLiveRegion="assertive" style={styles.gap}>
          <AppText variant="heading" style={{ color: colors.warning }} accessibilityRole="header">
            Checking your payment. Please don’t send again.
          </AppText>
          <AppText style={{ color: colors.ink }}>
            We didn’t hear back in time about {formatKobo(step.review.amountKobo)} to {step.review.payee}. Retry safely: it repeats the same
            request with your PIN and will not pay twice. Or check Activity first.
          </AppText>
          <Button label="Retry with my PIN" icon="arrowRight" onPress={() => pay.setStep({ kind: "approve", review: step.review, retry: true })} />
          <Button label="Check Activity" tone="secondary" icon="receipt" onPress={() => router.navigate("/payments")} />
        </Card>
      ) : null}

      {step.kind === "done" ? (
        <TransferResult
          receipt={step.receipt}
          replay={step.replay}
          limits={limits}
          onAnother={() => {
            setNumber("");
            setAmount("");
            pay.backToForm();
          }}
        />
      ) : null}
    </Screen>
  );
}

function TransferResult({ receipt, replay, limits, onAnother }: { receipt: TransferReceipt; replay: boolean; limits?: Limits; onAnother: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const posted = receipt.state === "POSTED";
  const held = receipt.state === "HELD";
  const title = posted ? "Transfer successful" : held ? "Held for a quick check" : "Transfer declined";
  return (
    <Card style={styles.gap} accessibilityLiveRegion="polite">
      <View style={[styles.badge, { backgroundColor: posted ? colors.mint : held ? colors.warningBg : colors.errorBg }]}>
        <Icon name={posted ? "check" : "shield"} size={26} color={posted ? colors.emerald : held ? colors.warning : colors.error} />
      </View>
      <AppText variant="title" accessibilityRole="header">
        {title}
      </AppText>
      <View accessible accessibilityLabel={`${spokenKobo(receipt.amountKobo)} to ${receipt.counterparty}`}>
        <AppText variant="amount" style={styles.big}>
          {formatKobo(receipt.amountKobo)}
        </AppText>
        <AppText variant="small">to {receipt.counterparty}</AppText>
      </View>
      {held ? (
        <AppText style={{ color: colors.ink }}>
          ZubeKobo Shield wants a person to check this one. The money is reserved, not sent. You’ll see the decision in Activity, and you can
          cancel it on the website while it waits.
        </AppText>
      ) : null}
      {!posted && !held ? (
        <AppText style={{ color: colors.error }}>
          No money moved. {declineText(receipt.reason, { remainingKobo: limits?.remainingKobo, perPaymentKobo: limits?.perPaymentKobo })}
        </AppText>
      ) : null}
      {replay ? <AppText variant="small">This is the answer to your earlier request. Nothing was sent twice.</AppText> : null}
      <View style={styles.rows}>
        <DetailRow label="Account" value={receipt.counterpartyReference} mono />
        {receipt.reference ? <DetailRow label="Reference" value={receipt.reference} mono /> : null}
        <DetailRow label="Fee" value={formatKobo(0)} spoken={spokenKobo(0)} />
      </View>
      <Button label="Done" icon="home" onPress={() => router.navigate("/home")} />
      {posted ? (
        <Button
          label="Share receipt"
          tone="secondary"
          icon="receipt"
          onPress={() =>
            void Share.share({
              message: receiptText(
                [
                  ["Amount", formatKobo(receipt.amountKobo)],
                  ["To", receipt.counterparty],
                  ["Account", receipt.counterpartyReference],
                  ["Reference", receipt.reference ?? ""],
                ],
                title,
              ),
            }).catch(() => {})
          }
        />
      ) : null}
      <Button label="Send another" tone="quiet" onPress={onAnother} />
    </Card>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  big: { fontSize: 30, lineHeight: 38 },
  gap: { gap: space.md },
  saved: { gap: space.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  chip: {
    minHeight: TOUCH,
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs + 2,
    paddingHorizontal: space.md,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  chipOn: { borderColor: colors.emerald, backgroundColor: colors.mint },
  badge: { width: 52, height: 52, borderRadius: radius.control, alignItems: "center", justifyContent: "center" },
  rows: { backgroundColor: colors.raised, borderRadius: 16, paddingHorizontal: space.md, paddingVertical: space.xs },
});
