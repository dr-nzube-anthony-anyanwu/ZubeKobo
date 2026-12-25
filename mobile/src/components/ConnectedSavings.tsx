import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { FormAlert } from "@/components/FormAlert";
import { DetailRow, PinApproval } from "@/components/PinApproval";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { useAuth } from "@/lib/auth/AuthProvider";
import type { Goals, NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { formatKobo, spokenKobo } from "@/lib/money";
import { toKobo } from "@/lib/pay";
import { dayLabel, lagosTime } from "@/lib/records";
import { UNCERTAIN_TEXT, useAction } from "@/lib/useAction";
import { radius, space, useColors, useStyles, type Palette } from "@/theme";

type Goal = Goals["goals"][number];
type Movement = { id: string; kind: string; amountKobo: number; at: string };
type Pending = { goal: Goal; direction: "deposits" | "withdrawals"; amountKobo: number };

const loadGoals = (c: NativeAuth) => c.get<Goals>("/savings");

// The customer's own savings goals from Java, with the web's actions (M8.5): create a goal, add or withdraw
// money with the PIN (each move once per key), see its history and close an empty goal. Progress is Java's.
export function ConnectedSavings() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const read = useConnectedRead(loadGoals);
  const action = useAction();
  const [pending, setPending] = useState<Pending | null>(null);
  const [alert, setAlert] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  if (read.status === "loading" && !read.data) {
    return (
      <Card accessible accessibilityLabel="Loading your savings">
        <View style={styles.row}>
          <ActivityIndicator color={colors.emerald} />
          <AppText>Loading your savings…</AppText>
        </View>
      </Card>
    );
  }
  if (!read.data) {
    return (
      <Card tone="warning">
        <AppText variant="small" style={{ color: colors.ink }}>
          Your savings could not load. Check the USB connection and that ZubeKobo is running.
        </AppText>
        <Button label="Retry" icon="arrowRight" onPress={read.reload} />
      </Card>
    );
  }

  const move = async (pin: string) => {
    if (!pending) return;
    const { goal, direction, amountKobo } = pending;
    const outcome = await action.run(`/savings/${goal.id}/${direction}`, { amountKobo, pin }, {
      subject: `${direction}:${goal.id}:${amountKobo}`,
      fallback: "That could not be completed.",
    });
    if (outcome.kind === "ok") {
      setPending(null);
      setAlert(null);
      setNote(`${direction === "deposits" ? "Added" : "Withdrew"} ${formatKobo(amountKobo)} ${direction === "deposits" ? "to" : "from"} ${goal.name}.`);
      read.reload();
    } else {
      setAlert(outcome.kind === "uncertain" ? UNCERTAIN_TEXT : outcome.text);
    }
  };

  const close = async (g: Goal) => {
    const outcome = await action.run(`/savings/${g.id}/close`, undefined);
    setNote(outcome.kind === "ok" ? `Closed ${g.name}.` : outcome.kind === "uncertain" ? "We didn’t hear back. Pull down to check." : outcome.text);
    read.reload();
  };

  if (pending) {
    const verb = pending.direction === "deposits" ? "Add" : "Withdraw";
    return (
      <PinApproval
        title={`${verb} ${formatKobo(pending.amountKobo)} ${pending.direction === "deposits" ? "to" : "from"} ${pending.goal.name}?`}
        alert={alert}
        busy={action.busy}
        retry={false}
        approveLabel={`Approve and ${verb.toLowerCase()}`}
        onApprove={(pin) => void move(pin)}
        onCancel={() => {
          setPending(null);
          setAlert(null);
        }}
      >
        <DetailRow label="Amount" value={formatKobo(pending.amountKobo)} spoken={spokenKobo(pending.amountKobo)} />
        <DetailRow label="Goal" value={pending.goal.name} />
        <DetailRow label="Saved now" value={formatKobo(pending.goal.balanceKobo)} spoken={spokenKobo(pending.goal.balanceKobo)} />
      </PinApproval>
    );
  }

  const open = read.data.goals.filter((g) => g.status === "OPEN");
  const total = open.reduce((sum, g) => sum + g.balanceKobo, 0);
  return (
    <>
      <View accessible accessibilityLabel={`Total saved ${spokenKobo(total)}`}>
        <AppText variant="label">Total saved</AppText>
        <AppText variant="amount" style={styles.total}>
          {formatKobo(total)}
        </AppText>
      </View>
      {note ? (
        <AppText variant="strong" style={{ color: colors.emerald }} accessibilityLiveRegion="polite">
          {note}
        </AppText>
      ) : null}
      {open.map((g) => (
        <GoalCard
          key={g.id}
          goal={g}
          busy={action.busy}
          onMove={(direction, amountKobo) => {
            setNote(null);
            setAlert(null);
            setPending({ goal: g, direction, amountKobo });
          }}
          onClose={() => void close(g)}
        />
      ))}
      <NewGoal
        onCreated={(name) => {
          setNote(`Created ${name}.`);
          read.reload();
        }}
      />
    </>
  );
}

function GoalCard({ goal: g, busy, onMove, onClose }: {
  goal: Goal;
  busy: boolean;
  onMove: (direction: "deposits" | "withdrawals", amountKobo: number) => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { native } = useAuth();
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [history, setHistory] = useState<Movement[] | null>(null);

  const start = (direction: "deposits" | "withdrawals") => {
    const kobo = toKobo(amount);
    if (!kobo) {
      setError("Enter an amount in naira, with up to two decimal places.");
      return;
    }
    if (direction === "withdrawals" && kobo > g.balanceKobo) {
      setError(`You can withdraw up to ${formatKobo(g.balanceKobo)}.`);
      return;
    }
    setError(undefined);
    setAmount("");
    onMove(direction, kobo);
  };

  const toggleHistory = () => {
    if (history) {
      setHistory(null);
      return;
    }
    native
      ?.get<{ items: Movement[] }>(`/savings/${g.id}/history`)
      .then((h) => setHistory(h.items))
      .catch(() => setHistory([]));
  };

  return (
    <Card>
      <View style={styles.head}>
        <View style={styles.icon}>
          <Icon name="save" color={colors.emerald} />
        </View>
        <AppText variant="heading" accessibilityRole="header" style={styles.flex}>
          {g.name}
        </AppText>
      </View>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`${g.name}: ${spokenKobo(g.balanceKobo)} saved of ${spokenKobo(g.targetKobo)}${g.reached ? ", target reached" : ""}`}
        accessibilityValue={{ min: 0, max: 100, now: g.progressPercent }}
      >
        <AppText variant="amount" style={styles.amount}>
          {formatKobo(g.balanceKobo)}
        </AppText>
        <AppText variant="small">
          saved of {formatKobo(g.targetKobo)} · {g.progressPercent}%{g.targetDate ? ` · by ${dayLabel(g.targetDate)}` : ""}
        </AppText>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${g.progressPercent}%` }]} />
        </View>
      </View>
      {g.reached ? <AppText variant="strong">Target reached.</AppText> : null}
      <Field label="Amount (₦)" value={amount} onChangeText={setAmount} error={error} keyboardType="decimal-pad" inputMode="decimal" maxLength={16} placeholder="5,000" />
      <Button label="Add money" icon="arrowDown" disabled={busy} onPress={() => start("deposits")} />
      {g.balanceKobo > 0 ? <Button label="Withdraw" tone="secondary" disabled={busy} onPress={() => start("withdrawals")} /> : null}
      <Button label={history ? "Hide history" : "Show history"} tone="quiet" onPress={toggleHistory} />
      {history ? (
        history.length ? (
          history.map((m) => (
            <View
              key={m.id}
              style={styles.movement}
              accessible
              accessibilityLabel={`${m.kind === "SAVINGS_DEPOSIT" ? "Added" : m.kind === "SAVINGS_WITHDRAWAL" ? "Withdrawn" : m.kind} ${spokenKobo(m.amountKobo)}, ${lagosTime(m.at)}`}
            >
              <AppText variant="small" style={{ color: colors.ink }}>
                {m.kind === "SAVINGS_DEPOSIT" ? "Added" : m.kind === "SAVINGS_WITHDRAWAL" ? "Withdrawn" : m.kind} · {lagosTime(m.at)}
              </AppText>
              <AppText variant="amount">{formatKobo(m.amountKobo)}</AppText>
            </View>
          ))
        ) : (
          <AppText variant="small">No movements yet.</AppText>
        )
      ) : null}
      {g.balanceKobo === 0 ? <Button label="Close this goal" tone="danger" disabled={busy} onPress={onClose} /> : null}
    </Card>
  );
}

function NewGoal({ onCreated }: { onCreated: (name: string) => void }) {
  const action = useAction();
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [errors, setErrors] = useState<{ name?: string; target?: string }>({});
  const [alert, setAlert] = useState<string | null>(null);

  const create = async () => {
    const trimmed = name.trim();
    const targetKobo = toKobo(target);
    const found = {
      name: trimmed.length >= 1 && trimmed.length <= 40 ? undefined : "Enter a name of up to 40 characters.",
      target: targetKobo ? undefined : "Enter a target in naira.",
    };
    setErrors(found);
    if (found.name || found.target || !targetKobo) return;
    const outcome = await action.run("/savings", { name: trimmed, targetKobo }, { fallback: "That goal could not be created. You can have up to ten." });
    if (outcome.kind === "ok") {
      setName("");
      setTarget("");
      setAlert(null);
      onCreated(trimmed);
    } else {
      setAlert(outcome.kind === "uncertain" ? "We didn’t hear back. Pull down to check before trying again." : outcome.text);
    }
  };

  return (
    <Card>
      <AppText variant="heading">New goal</AppText>
      <Field label="Name" hint="For example “Rent” or “New laptop”." value={name} onChangeText={setName} error={errors.name} maxLength={40} />
      <Field label="Target (₦)" value={target} onChangeText={setTarget} error={errors.target} keyboardType="decimal-pad" inputMode="decimal" maxLength={16} placeholder="100,000" />
      <FormAlert message={alert} />
      <Button label={action.busy ? "Creating…" : "Create goal"} icon="save" disabled={action.busy} onPress={() => void create()} />
    </Card>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm + 4 },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm + 4 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.mint, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  total: { fontSize: 30, lineHeight: 38 },
  amount: { fontSize: 28, lineHeight: 36 },
  track: { height: 12, borderRadius: radius.pill, backgroundColor: colors.line, marginTop: space.sm, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: colors.leaf, borderRadius: radius.pill },
  movement: { flexDirection: "row", justifyContent: "space-between", paddingVertical: space.xs },
});
