import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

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
import { formatKobo, spokenKobo } from "@/lib/money";
import { declineText, meterScenario, normalizeMeter, reviewProblem, toKobo, type BillCatalogue, type BillReceipt, type BillReview, type PendingPayment } from "@/lib/pay";
import { forgetPending, pendingFor, usePayment } from "@/lib/usePayment";
import { radius, space, TOUCH, useColors, useStyles, type Palette } from "@/theme";

type Meter = BillCatalogue["meters"][number];

async function loadBillSide(client: NativeAuth) {
  const [self, limits, catalogue] = await Promise.all([
    client.get<AppSelf>("/me"),
    client.get<Limits>("/limits"),
    client.get<BillCatalogue>("/billers").catch(() => null),
  ]);
  return { self, limits, meters: catalogue?.meters ?? null };
}

/** The largest bill the server reviews (₦1,000,000). */
const MAX_BILL_KOBO = 100_000_000;

// M8.4: a simulated electricity payment to a fictional meter, approved with the transaction PIN. Java
// reserves the money, calls the simulated provider once and settles or releases it; the phone shows it.
export function BillsScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { native, session } = useAuth();
  const side = useConnectedRead(loadBillSide);
  const pay = usePayment<BillReceipt>("bill");
  const [meter, setMeter] = useState<Meter | null>(null);
  // Or the customer types a meter number; Java looks it up and the review shows the holder before paying.
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [amount, setAmount] = useState("");
  const [errors, setErrors] = useState<{ meter?: string; amount?: string }>({});
  const [reviewing, setReviewing] = useState(false);
  const [pending, setPending] = useState<PendingPayment | null>(null);
  const [reviewed, setReviewed] = useState<BillReview | null>(null);
  const username = session?.username;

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

  // A pending bill keeps its money on hold until the provider answers; check every 3 seconds for a minute.
  const step = pay.step;
  const pendingBill = step.kind === "done" && step.receipt.state === "PENDING" ? step.receipt.id : null;
  const { setStep } = pay;
  useEffect(() => {
    if (!pendingBill || !native) return;
    let tries = 0;
    const timer = setInterval(() => {
      tries++;
      native
        .get<BillReceipt>(`/bills/${pendingBill}`)
        .then((bill) => {
          if (bill.state !== "PENDING") setStep({ kind: "done", receipt: bill, replay: false });
        })
        .catch(() => {});
      if (tries >= 20) clearInterval(timer);
    }, 3000);
    return () => clearInterval(timer);
  }, [pendingBill, native, setStep]);

  if (!native || session?.mode !== "native") {
    return (
      <Screen>
        <Card>
          <AppText variant="heading">Paying bills needs connected mode</AppText>
          <AppText variant="small">The sample wallet only shows a story. Sign in with your ZubeKobo account to pay a bill.</AppText>
        </Card>
      </Screen>
    );
  }

  const review = async () => {
    if (reviewing) return;
    const kobo = toKobo(amount);
    const found = {
      meter: typing
        ? normalizeMeter(typed)
          ? undefined
          : "Enter a ZubeKobo practice meter number, for example ZKM-1000-0001."
        : meter
          ? undefined
          : "Choose a meter or type a meter number.",
      amount: kobo && kobo <= MAX_BILL_KOBO ? undefined : "Enter an amount in naira, up to ₦1,000,000.00.",
    };
    setErrors(found);
    const meterNumber = typing ? normalizeMeter(typed) : (meter?.meterNumber ?? null);
    if (found.meter || found.amount || !meterNumber || !kobo) {
      pay.setAlert("Please check the highlighted fields.");
      return;
    }
    setReviewing(true);
    pay.setAlert(null);
    try {
      const answer = await native.post("/bill-intents", { meterNumber, amountKobo: kobo });
      if (answer.status !== 201) {
        pay.setAlert(reviewProblem(answer.status, answer.body, "bill"));
        return;
      }
      const r = answer.body as BillReview;
      setReviewed(r);
      pay.review({ intentId: r.intentId, amountKobo: r.amountKobo, feeKobo: r.feeKobo, payee: r.holder });
    } catch (error) {
      if (error instanceof SessionEnded) pay.ended();
    } finally {
      setReviewing(false);
    }
  };

  const meters = side.data?.meters;

  return (
    <Screen>
      {pending && step.kind !== "approve" && step.kind !== "uncertain" ? (
        <PendingReminder
          pending={pending}
          onRetry={pending.kind === "bill" ? () => pay.resume(pending) : undefined}
          onForget={() => void forgetPending().then(() => setPending(null))}
        />
      ) : null}

      {step.kind === "form" && !pending ? (
        <>
          <View>
            <AppText variant="title" accessibilityRole="header">
              Pay bills
            </AppText>
            <AppText variant="small">A simulated electricity payment. Fictional meters only; the token cannot be used.</AppText>
          </View>
          {side.data ? (
            <Card accessible accessibilityLabel={`Available ${spokenKobo(side.data.self.wallet.availableKobo)}`}>
              <AppText variant="label">Available now</AppText>
              <AppText variant="amount" style={styles.big}>
                {formatKobo(side.data.self.wallet.availableKobo)}
              </AppText>
            </Card>
          ) : null}
          {side.data && meters === null ? (
            <Card tone="warning">
              <AppText variant="strong">Bills aren’t available right now</AppText>
              <AppText variant="small" style={{ color: colors.ink }}>The simulated electricity provider is switched off on this server. Your wallet is unaffected.</AppText>
            </Card>
          ) : null}
          {meters && meters.length ? (
            <View style={styles.meters} accessibilityRole="radiogroup" accessibilityLabel="Meter">
              <AppText variant="strong" aria-hidden>
                Meter
              </AppText>
              {meters.map((m) => {
                const on = !typing && meter?.meterNumber === m.meterNumber;
                return (
                  <Pressable
                    key={m.meterNumber}
                    onPress={() => {
                      setTyping(false);
                      setMeter(m);
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`${m.holder}, ${m.billerName}, meter ${m.meterNumber}. ${meterScenario[m.meterNumber] ?? ""}`}
                    style={({ pressed }) => [styles.meter, on && styles.meterOn, pressed && { opacity: 0.85 }]}
                  >
                    <Icon name="bolt" size={22} color={colors.emerald} />
                    <View style={styles.meterText}>
                      <AppText variant="strong">{m.holder}</AppText>
                      <AppText variant="small">
                        {m.billerName} · {m.meterNumber}
                      </AppText>
                      {meterScenario[m.meterNumber] ? (
                        <AppText variant="small" style={{ color: colors.ink }}>
                          {meterScenario[m.meterNumber]}
                        </AppText>
                      ) : null}
                    </View>
                    {on ? <Icon name="check" size={20} color={colors.emerald} /> : null}
                  </Pressable>
                );
              })}
              <Pressable
                onPress={() => setTyping(true)}
                accessibilityRole="radio"
                accessibilityState={{ checked: typing }}
                accessibilityLabel="Type a meter number"
                style={({ pressed }) => [styles.meter, typing && styles.meterOn, pressed && { opacity: 0.85 }]}
              >
                <Icon name="search" size={22} color={colors.emerald} />
                <View style={styles.meterText}>
                  <AppText variant="strong">Type a meter number</AppText>
                  <AppText variant="small">We look it up and show the holder before you pay.</AppText>
                </View>
                {typing ? <Icon name="check" size={20} color={colors.emerald} /> : null}
              </Pressable>
              {typing ? (
                <Field
                  label="Meter number"
                  hint="Fictional ZubeKobo meters only, for example ZKM-1000-0001."
                  value={typed}
                  onChangeText={setTyped}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  autoComplete="off"
                  maxLength={20}
                  placeholder="ZKM-1000-0001"
                />
              ) : null}
              {errors.meter ? (
                <AppText variant="small" style={{ color: colors.error }}>
                  {errors.meter}
                </AppText>
              ) : null}
            </View>
          ) : null}
          {meters && meters.length ? (
            <>
              <Field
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
              <Button label={reviewing ? "Checking…" : "Review bill"} icon="arrowRight" disabled={reviewing} onPress={review} />
              <AppText variant="small">Nothing is paid until you approve it with your PIN on the next step.</AppText>
            </>
          ) : (
            <FormAlert message={pay.alert} />
          )}
        </>
      ) : null}

      {step.kind === "approve" ? (
        <PinApproval
          title={step.retry ? "Retry this bill payment?" : `Pay ${formatKobo(step.review.amountKobo)} for electricity?`}
          alert={pay.alert}
          busy={pay.busy}
          retry={step.retry}
          approveLabel={step.retry ? "Retry with PIN" : "Approve and pay"}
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
          <DetailRow label="Meter holder" value={step.review.payee} />
          {reviewed && reviewed.intentId === step.review.intentId ? (
            <>
              <DetailRow label="Biller" value={reviewed.billerName} />
              <DetailRow label="Meter" value={reviewed.meterNumber} mono />
              <DetailRow label="Address" value={reviewed.address} />
            </>
          ) : null}
          <DetailRow label="Fee" value={formatKobo(step.review.feeKobo)} spoken={spokenKobo(step.review.feeKobo)} />
        </PinApproval>
      ) : null}

      {step.kind === "uncertain" ? (
        <Card tone="warning" accessibilityLiveRegion="assertive" style={styles.gap}>
          <AppText variant="heading" style={{ color: colors.warning }} accessibilityRole="header">
            Checking your bill. Please don’t pay again.
          </AppText>
          <AppText style={{ color: colors.ink }}>
            We didn’t hear back in time about {formatKobo(step.review.amountKobo)} for {step.review.payee}. Retry safely: it repeats the same
            request with your PIN and will not pay twice. Any money on hold stays reserved, not spent.
          </AppText>
          <Button label="Retry with my PIN" icon="arrowRight" onPress={() => pay.setStep({ kind: "approve", review: step.review, retry: true })} />
          <Button label="Check Activity" tone="secondary" icon="receipt" onPress={() => router.navigate("/payments")} />
        </Card>
      ) : null}

      {step.kind === "done" ? (
        <BillResult
          bill={step.receipt}
          replay={step.replay}
          limits={side.data?.limits}
          onAnother={() => {
            setAmount("");
            pay.backToForm();
          }}
        />
      ) : null}
    </Screen>
  );
}

const titles: Record<string, string> = { POSTED: "Bill paid", PENDING: "Payment pending", FAILED: "Payment failed", DECLINED: "Bill declined" };

function BillResult({ bill, replay, limits, onAnother }: { bill: BillReceipt; replay: boolean; limits?: Limits; onAnother: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const paid = bill.state === "POSTED";
  const waiting = bill.state === "PENDING";
  return (
    <Card style={styles.gap} accessibilityLiveRegion="polite">
      <View style={[styles.badge, { backgroundColor: paid ? colors.mint : waiting ? colors.warningBg : colors.errorBg }]}>
        <Icon name={paid ? "check" : "bolt"} size={26} color={paid ? colors.emerald : waiting ? colors.warning : colors.error} />
      </View>
      <AppText variant="title" accessibilityRole="header">
        {titles[bill.state] ?? bill.state}
      </AppText>
      <View accessible accessibilityLabel={`${spokenKobo(bill.amountKobo)} for ${bill.holder}`}>
        <AppText variant="amount" style={styles.big}>
          {formatKobo(bill.amountKobo)}
        </AppText>
        <AppText variant="small">
          {bill.billerName} · {bill.holder}
        </AppText>
      </View>
      {waiting ? (
        <AppText style={{ color: colors.ink }}>
          The provider hasn’t answered yet. Your money is on hold, not spent, and this updates by itself. If it fails, the hold is released.
        </AppText>
      ) : null}
      {bill.state === "FAILED" ? <AppText style={{ color: colors.error }}>The provider could not complete it. The hold was released; no money moved.</AppText> : null}
      {bill.state === "DECLINED" ? (
        <AppText style={{ color: colors.error }}>
          No money moved. {declineText(bill.reason, { remainingKobo: limits?.remainingKobo, perPaymentKobo: limits?.perPaymentKobo })}
        </AppText>
      ) : null}
      {replay ? <AppText variant="small">This is the answer to your earlier request. Nothing was paid twice.</AppText> : null}
      <View style={styles.rows}>
        <DetailRow label="Meter" value={bill.meterNumber} mono />
        {paid && bill.token ? <DetailRow label="Simulated token (not usable)" value={bill.token} mono /> : null}
      </View>
      <Button label="Done" icon="home" onPress={() => router.navigate("/home")} />
      <Button label="Pay another bill" tone="quiet" onPress={onAnother} />
    </Card>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  big: { fontSize: 30, lineHeight: 38 },
  gap: { gap: space.md },
  meters: { gap: space.sm },
  meter: {
    minHeight: TOUCH + 16,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm + 4,
    padding: space.md,
    borderRadius: radius.control,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  meterOn: { borderColor: colors.emerald, backgroundColor: colors.mint },
  meterText: { flex: 1, gap: 2 },
  badge: { width: 52, height: 52, borderRadius: radius.control, alignItems: "center", justifyContent: "center" },
  rows: { backgroundColor: colors.raised, borderRadius: 16, paddingHorizontal: space.md, paddingVertical: space.xs },
});
