import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { FormAlert } from "@/components/FormAlert";
import { DetailRow, PinApproval } from "@/components/PinApproval";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Screen } from "@/components/ui/Screen";
import type { components } from "@/lib/api/openapi.d.ts";
import type { NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { formatKobo, spokenKobo } from "@/lib/money";
import { toKobo } from "@/lib/pay";
import { dayLabel } from "@/lib/records";
import { UNCERTAIN_TEXT, useAction } from "@/lib/useAction";
import { radius, space, TOUCH, useColors, useStyles, type Palette } from "@/theme";

type Loans = components["schemas"]["Loans"];
type Loan = components["schemas"]["Loan"];
type Quote = components["schemas"]["LoanQuote"];

const loadLoans = (c: NativeAuth) => c.get<Loans>("/loans");
const stateWords: Record<string, string> = { PAID: "Paid", OVERDUE: "Overdue", DUE: "Due today", UPCOMING: "Upcoming" };

// M8.5: simulated loans, as on the web: a quote from Java (no fee, fixed instalments), accepted with the
// PIN; repayments with the PIN. Java checks the tier, the one-loan rule and every amount.
export function LoansScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const read = useConnectedRead(loadLoans);
  const action = useAction();
  const [principal, setPrincipal] = useState("");
  const [months, setMonths] = useState(3);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [approving, setApproving] = useState<{ kind: "accept"; quote: Quote } | { kind: "repay"; loan: Loan; amountKobo: number } | null>(null);
  const [repay, setRepay] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [alert, setAlert] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const ask = async () => {
    const kobo = toKobo(principal);
    if (!kobo) {
      setError("Enter an amount between ₦5,000 and ₦100,000.");
      return;
    }
    setError(undefined);
    const outcome = await action.run("/loan-quotes", { principalKobo: kobo, months }, { fallback: "We couldn’t prepare a quote." });
    if (outcome.kind === "ok") {
      setQuote(outcome.body as Quote);
      setAlert(null);
    } else setAlert(outcome.kind === "uncertain" ? "We didn’t hear back. Please ask again." : outcome.text);
  };

  const approve = async (pin: string) => {
    if (!approving) return;
    const outcome =
      approving.kind === "accept"
        ? await action.run(`/loan-quotes/${approving.quote.id}/accept`, { pin }, { subject: `accept:${approving.quote.id}`, fallback: "That quote could not be accepted." })
        : await action.run(`/loans/${approving.loan.id}/repayments`, { amountKobo: approving.amountKobo, pin }, {
            subject: `repay:${approving.loan.id}:${approving.amountKobo}`,
            fallback: "That repayment could not be completed.",
          });
    if (outcome.kind === "ok") {
      setNote(approving.kind === "accept" ? `${formatKobo(approving.quote.principalKobo)} was paid into your wallet.` : `Repaid ${formatKobo(approving.amountKobo)}.`);
      setApproving(null);
      setQuote(null);
      setRepay("");
      setAlert(null);
      read.reload();
    } else setAlert(outcome.kind === "uncertain" ? UNCERTAIN_TEXT : outcome.text);
  };

  if (approving) {
    return (
      <Screen>
        <PinApproval
          title={approving.kind === "accept" ? `Borrow ${formatKobo(approving.quote.principalKobo)}?` : `Repay ${formatKobo(approving.amountKobo)}?`}
          alert={alert}
          busy={action.busy}
          retry={false}
          approveLabel={approving.kind === "accept" ? "Approve and borrow" : "Approve and repay"}
          onApprove={(pin) => void approve(pin)}
          onCancel={() => {
            setApproving(null);
            setAlert(null);
          }}
        >
          {approving.kind === "accept" ? (
            <>
              <DetailRow label="You receive" value={formatKobo(approving.quote.principalKobo)} spoken={spokenKobo(approving.quote.principalKobo)} />
              <DetailRow label="Fee" value={formatKobo(approving.quote.feeKobo)} spoken={spokenKobo(approving.quote.feeKobo)} />
              <DetailRow label="You repay" value={`${formatKobo(approving.quote.totalKobo)} over ${approving.quote.months} months`} />
            </>
          ) : (
            <>
              <DetailRow label="Amount" value={formatKobo(approving.amountKobo)} spoken={spokenKobo(approving.amountKobo)} />
              <DetailRow label="Still owed" value={formatKobo(approving.loan.outstandingKobo)} spoken={spokenKobo(approving.loan.outstandingKobo)} />
            </>
          )}
        </PinApproval>
      </Screen>
    );
  }

  const active = read.data?.active ?? null;
  return (
    <Screen onRefresh={read.reload} refreshing={read.status === "loading" && !!read.data}>
      <AppText variant="title" accessibilityRole="header">
        Loans
      </AppText>
      <AppText variant="small">Simulated loans with no fee. Tier 2 · Plus or higher, one loan at a time.</AppText>
      {note ? (
        <AppText variant="strong" style={{ color: colors.emerald }} accessibilityLiveRegion="polite">
          {note}
        </AppText>
      ) : null}
      {!read.data ? (
        read.status === "error" ? (
          <Card tone="warning">
            <AppText style={{ color: colors.ink }}>Your loans could not load.</AppText>
            <Button label="Retry" onPress={read.reload} />
          </Card>
        ) : (
          <ActivityIndicator color={colors.emerald} />
        )
      ) : active ? (
        <Card style={styles.gap}>
          <AppText variant="heading">Your loan</AppText>
          <View accessible accessibilityLabel={`Still owed ${spokenKobo(active.outstandingKobo)} of ${spokenKobo(active.totalKobo)}`}>
            <AppText variant="label">Still owed</AppText>
            <AppText variant="amount" style={styles.big}>
              {formatKobo(active.outstandingKobo)}
            </AppText>
            <AppText variant="small">
              Borrowed {formatKobo(active.principalKobo)} · repaid {formatKobo(active.paidKobo)} of {formatKobo(active.totalKobo)}
            </AppText>
          </View>
          {active.nextDue ? (
            <AppText style={{ color: active.nextDue.state === "OVERDUE" ? colors.error : colors.ink }}>
              Next: {formatKobo(active.nextDue.amountKobo ?? 0)} on {dayLabel(active.nextDue.dueDate ?? "")} · {stateWords[active.nextDue.state ?? ""] ?? active.nextDue.state}
            </AppText>
          ) : null}
          <View style={styles.rows}>
            {active.installments.map((i) => (
              <DetailRow key={i.number} label={`${i.number}. ${dayLabel(i.dueDate)} · ${stateWords[i.state] ?? i.state}`} value={formatKobo(i.amountKobo)} spoken={spokenKobo(i.amountKobo)} />
            ))}
          </View>
          <Field label="Repay (₦)" value={repay} onChangeText={setRepay} error={error} keyboardType="decimal-pad" inputMode="decimal" maxLength={16} placeholder={formatKobo(active.nextDue?.amountKobo ?? active.outstandingKobo)} />
          <FormAlert message={alert} />
          <Button
            label="Repay"
            icon="check"
            onPress={() => {
              const kobo = toKobo(repay);
              if (!kobo || kobo > active.outstandingKobo) {
                setError(`Enter up to ${formatKobo(active.outstandingKobo)}.`);
                return;
              }
              setError(undefined);
              setAlert(null);
              setApproving({ kind: "repay", loan: active, amountKobo: kobo });
            }}
          />
        </Card>
      ) : quote ? (
        <Card style={styles.gap}>
          <AppText variant="heading">Your quote</AppText>
          <View style={styles.rows}>
            <DetailRow label="You receive" value={formatKobo(quote.principalKobo)} spoken={spokenKobo(quote.principalKobo)} />
            <DetailRow label="Fee" value={formatKobo(quote.feeKobo)} spoken={spokenKobo(quote.feeKobo)} />
            <DetailRow label="You repay" value={formatKobo(quote.totalKobo)} spoken={spokenKobo(quote.totalKobo)} />
            {quote.installments.map((i) => (
              <DetailRow key={i.number} label={`Instalment ${i.number} · ${dayLabel(i.dueDate)}`} value={formatKobo(i.amountKobo)} spoken={spokenKobo(i.amountKobo)} />
            ))}
          </View>
          <AppText variant="small">This quote lasts a few minutes. Accepting pays the money into your wallet.</AppText>
          <Button label="Accept with PIN" icon="check" onPress={() => setApproving({ kind: "accept", quote })} />
          <Button label="Change the amount" tone="quiet" onPress={() => setQuote(null)} />
        </Card>
      ) : (
        <Card style={styles.gap}>
          <AppText variant="heading">Borrow</AppText>
          <Field label="Amount (₦)" hint="Between ₦5,000 and ₦100,000." value={principal} onChangeText={setPrincipal} error={error} keyboardType="decimal-pad" inputMode="decimal" maxLength={16} placeholder="30,000" />
          <AppText variant="strong">Months</AppText>
          <View style={styles.months} accessibilityRole="radiogroup">
            {[1, 2, 3, 4, 5, 6].map((m) => (
              <Pressable
                key={m}
                onPress={() => setMonths(m)}
                accessibilityRole="radio"
                accessibilityState={{ checked: months === m }}
                accessibilityLabel={`${m} ${m === 1 ? "month" : "months"}`}
                style={[styles.month, months === m && styles.monthOn]}
              >
                <AppText variant="strong">{m}</AppText>
              </Pressable>
            ))}
          </View>
          <FormAlert message={alert} />
          <Button label={action.busy ? "Checking…" : "See my quote"} icon="arrowRight" disabled={action.busy} onPress={() => void ask()} />
        </Card>
      )}
      {read.data && read.data.past.length ? (
        <Card style={styles.gap}>
          <AppText variant="heading">Past loans</AppText>
          {read.data.past.map((l) => (
            <DetailRow key={l.id} label={l.closedAt ? `Closed ${dayLabel(l.closedAt.slice(0, 10))}` : "Closed"} value={`${formatKobo(l.principalKobo)} over ${l.months} months`} />
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  gap: { gap: space.md },
  big: { fontSize: 30, lineHeight: 38 },
  rows: { backgroundColor: colors.raised, borderRadius: 16, paddingHorizontal: space.md, paddingVertical: space.xs },
  months: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  month: { minWidth: TOUCH, minHeight: TOUCH, alignItems: "center", justifyContent: "center", borderRadius: radius.control, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.white },
  monthOn: { borderColor: colors.emerald, backgroundColor: colors.mint },
});
