import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { FormAlert } from "@/components/FormAlert";
import { SelfieCamera } from "@/components/SelfieCamera";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Screen } from "@/components/ui/Screen";
import type { components } from "@/lib/api/openapi.d.ts";
import { useAuth } from "@/lib/auth/AuthProvider";
import type { NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { newRequestKey } from "@/lib/pending";
import { useAction } from "@/lib/useAction";
import { radius, space, TOUCH, useColors, useStyles, type Palette } from "@/theme";

type Verification = components["schemas"]["Verification"];
type Tier = "TIER_1" | "TIER_2" | "TIER_3";

const loadVerification = (c: NativeAuth) => c.get<Verification>("/verification");

const tierNames: Record<string, string> = { UNVERIFIED: "Unverified", TIER_1: "Tier 1 · Basic", TIER_2: "Tier 2 · Plus", TIER_3: "Tier 3 · Enhanced" };
const intro: Record<Tier, [string, string]> = {
  TIER_1: ["Finish setup to start sending", "A simulated identity check with fictional practice details. No real ID, BVN or NIN is used or stored. You can already receive money."],
  TIER_2: ["Upgrade to Tier 2 · Plus", "Raise your limits to ₦100,000 per payment and ₦200,000 per day with a practice ID code, then your camera (the picture stays on this phone) or a sample portrait. No face matching takes place."],
  TIER_3: ["Upgrade to Tier 3 · Enhanced", "Raise your limits to ₦500,000 per payment and ₦1,000,000 per day with a fictional address and a practice bill. A reviewer checks it, usually within minutes."],
};
const reasonText: Record<string, string> = {
  NAME_MISMATCH: "the sample name does not match your profile",
  DOCUMENT_EXPIRED: "the document has expired (simulated)",
  POOR_QUALITY: "the selfie is too dark (simulated)",
  STALE_DOCUMENT: "the bill is more than three months old (simulated)",
  ADDRESS_MISMATCH: "the bill is for a different address",
  STALE_APPLICATION: "your tier changed while it was waiting",
};
const fields: Record<Tier, { name: string; label: string; example: string }[]> = {
  TIER_1: [
    { name: "alias", label: "Fictional alias", example: "Demo-Amara" },
    { name: "practiceCode", label: "Practice NIN code", example: "ZK-NIN-4826" },
  ],
  TIER_2: [{ name: "documentCode", label: "Practice ID code", example: "ZK-ID-3159" }],
  TIER_3: [
    { name: "unit", label: "Unit number", example: "14" },
    { name: "street", label: "Street name", example: "Crescent" },
    { name: "billCode", label: "Practice bill code", example: "ZK-BILL-8041" },
  ],
};
const choices: Record<string, Record<string, string>> = {
  documentType: { PRACTICE_PASSPORT: "Practice passport", PRACTICE_LICENCE: "Practice driving licence" },
  selfie: { CAMERA: "Use my camera · nothing leaves this phone", PORTRAIT_A: "Sample portrait A · clear", PORTRAIT_B: "Sample portrait B · the retake case" },
  proofType: { ELECTRICITY: "Electricity bill", WATER: "Water bill" },
};
const choiceFor: Record<Tier, string[]> = { TIER_1: [], TIER_2: ["documentType", "selfie"], TIER_3: ["proofType"] };

// The ladder (limits from verify.limit_policy version 1) and what each step asks for.
const ladder: { tier: string; name: string; unlocks: string }[] = [
  { tier: "UNVERIFIED", name: "Unverified", unlocks: "Receive money only" },
  { tier: "TIER_1", name: "Tier 1 · Basic", unlocks: "Send up to ₦25,000 a payment, ₦50,000 a day" },
  { tier: "TIER_2", name: "Tier 2 · Plus", unlocks: "Up to ₦100,000 a payment, ₦200,000 a day, and loans" },
  { tier: "TIER_3", name: "Tier 3 · Enhanced", unlocks: "Up to ₦500,000 a payment, ₦1,000,000 a day" },
];
const needs: Record<Tier, string> = {
  TIER_1: "A made-up alias and a practice NIN code. Approved at once.",
  TIER_2: "A practice ID, then a selfie with your camera or a sample portrait. Approved at once.",
  TIER_3: "A fictional address and a practice bill. A reviewer checks it, usually within minutes.",
};
// Each tier's form in numbered steps: a heading, a line of help, then its choices and fields.
const steps: Record<Tier, { title: string; help: string; choices: string[]; fields: string[] }[]> = {
  TIER_1: [{ title: "Your practice identity", help: "Invent an alias that starts with Demo-, and use a practice NIN code.", choices: [], fields: ["alias", "practiceCode"] }],
  TIER_2: [
    { title: "Practice ID", help: "Pick a practice document and type its code.", choices: ["documentType"], fields: ["documentCode"] },
    { title: "Selfie", help: "Take a picture with your front camera (it never leaves this phone), or use a sample portrait.", choices: ["selfie"], fields: [] },
  ],
  TIER_3: [
    { title: "Fictional address", help: "A made-up unit number and street.", choices: [], fields: ["unit", "street"] },
    { title: "Practice bill", help: "Pick a bill type and type its practice code.", choices: ["proofType"], fields: ["billCode"] },
  ],
};
const choiceTitles: Record<string, string> = { documentType: "Document type", selfie: "How to do the selfie", proofType: "Bill type" };
// The camera is the default way to do the selfie; the sample portraits stay one tap away.
const defaults: Record<string, string> = { selfie: "CAMERA" };

// M8.5: Verify with typed fictional details, the same rules as the web. What is typed stays in this screen's
// memory only and is discarded after submitting; Java checks the formats and decides. The selfie step can
// use the front camera (M8.8): the preview is frozen on this phone only and no picture is saved or sent.
export function VerifyScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const { native } = useAuth();
  const read = useConnectedRead(loadVerification);
  const action = useAction();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const requestId = useRef<string | null>(null);
  const [captured, setCaptured] = useState(false);
  const v = read.data;

  if (!v) {
    return (
      <Screen>
        {read.status === "error" ? (
          <Card tone="warning">
            <AppText style={{ color: colors.ink }}>Verify could not load.</AppText>
            <Button label="Retry" onPress={read.reload} />
          </Card>
        ) : (
          <ActivityIndicator color={colors.emerald} />
        )}
      </Screen>
    );
  }

  const next = (v.nextTier ?? null) as Tier | null;
  const waiting = v.openApplication === "IN_REVIEW" || v.openApplication === "SUBMITTED";
  const set = (name: string, value: string) => setDraft((d) => ({ ...d, [name]: value }));
  const value = (name: string) => draft[name] ?? defaults[name] ?? "";
  const currentIndex = ladder.findIndex((l) => l.tier === v.tier);
  // Fills the codes the practice check expects (never a real ID), keeping the selfie choice.
  const fillExamples = (tier: Tier) => {
    const filled: Record<string, string> = {};
    for (const f of fields[tier]) filled[f.name] = f.example;
    for (const c of choiceFor[tier]) if (c !== "selfie") filled[c] = Object.keys(choices[c] ?? {})[0] ?? "";
    setDraft((d) => ({ ...d, ...filled }));
    setErrors({});
  };

  const submit = async (tier: Tier) => {
    const found: Record<string, string> = {};
    for (const f of fields[tier]) if (!(draft[f.name] ?? "").trim()) found[f.name] = `Enter the ${f.label.toLowerCase()}, for example ${f.example}.`;
    for (const c of choiceFor[tier]) if (!value(c)) found[c] = "Choose one.";
    if (tier === "TIER_2" && value("selfie") === "CAMERA" && !captured) found.selfie = "Take the picture first, or choose a sample portrait.";
    setErrors(found);
    if (Object.keys(found).length) return;
    const practice: Record<string, string> = {};
    for (const f of fields[tier]) practice[f.name] = (draft[f.name] ?? "").trim();
    for (const c of choiceFor[tier]) practice[c] = value(c);
    requestId.current ??= newRequestKey();
    const outcome = await action.run("/verification-applications", { requestId: requestId.current, targetTier: tier, practice }, {
      fallback: "Those details don’t match the practice formats. Check the examples and try again.",
    });
    if (outcome.kind === "uncertain") {
      setAlert("We didn’t hear back. Press Submit again: it repeats the same request.");
      return;
    }
    requestId.current = null;
    if (outcome.kind !== "ok") {
      setAlert(outcome.text);
      return;
    }
    setDraft({});
    setCaptured(false);
    setAlert(null);
    const decision = outcome.body as { outcome: string; reason?: string | null };
    if (decision.outcome === "IN_REVIEW") setResult("Submitted. A reviewer will decide shortly. You keep your current limits until then.");
    else if (decision.outcome === "APPROVED") setResult(`Simulated check approved. You are now ${tierNames[tier]}.`);
    else setResult(`Simulated check not approved: ${reasonText[decision.reason ?? ""] ?? "please try again"}. Your limits have not changed.`);
    // An instant decision was just shown, so its notice is already seen (as on the web).
    if (native && (decision.outcome === "APPROVED" || decision.outcome === "REJECTED")) {
      const fresh = await native.get<Verification>("/verification").catch(() => null);
      for (const n of fresh?.notices ?? []) await native.post(`/verification/notices/${n.id}/read`, undefined).catch(() => null);
    }
    read.reload();
  };

  return (
    <Screen onRefresh={read.reload} refreshing={read.status === "loading"}>
      <AppText variant="title" accessibilityRole="header">
        Verify
      </AppText>
      <AppText variant="small">
        Verify raises what you can send. Everything here is practice: invented details and fixed codes, never a real ID, BVN or NIN.
      </AppText>
      <Card style={styles.ladder}>
        {ladder.map((l, i) => {
          const done = i <= currentIndex;
          const isNext = l.tier === next;
          return (
            <View
              key={l.tier}
              style={styles.rung}
              accessible
              accessibilityLabel={`${l.name}. ${l.unlocks}. ${i === currentIndex ? "Your tier." : done ? "Done." : isNext ? "Next step." : "Later."}`}
            >
              <View style={[styles.dot, done ? styles.dotDone : isNext ? styles.dotNext : null]}>
                {done ? <Icon name="check" size={16} color={colors.onLime} /> : <AppText variant="label">{i}</AppText>}
              </View>
              <View style={styles.flex}>
                <AppText variant={i === currentIndex || isNext ? "strong" : "body"}>
                  {l.name}
                  {i === currentIndex ? " · you are here" : isNext ? " · next" : ""}
                </AppText>
                <AppText variant="small">{l.unlocks}</AppText>
              </View>
            </View>
          );
        })}
        {v.lastOutcome === "REJECTED" && v.lastReason ? (
          <AppText variant="small" style={{ color: colors.error }}>
            Last check not approved: {reasonText[v.lastReason] ?? v.lastReason}.
          </AppText>
        ) : null}
      </Card>
      {result ? (
        <AppText variant="strong" style={{ color: colors.emerald }} accessibilityLiveRegion="polite">
          {result}
        </AppText>
      ) : null}
      {v.notices?.map((n) => (
        <Card key={n.id} tone={n.outcome === "APPROVED" ? "paper" : "warning"}>
          <AppText variant="strong">
            {n.outcome === "APPROVED" ? `Approved: ${tierNames[n.tier] ?? n.tier}` : `Not approved: ${reasonText[n.reason ?? ""] ?? "please try again"}`}
          </AppText>
          <Button
            label="Got it"
            tone="quiet"
            onPress={() => void native?.post(`/verification/notices/${n.id}/read`, undefined).then(() => read.reload())}
          />
        </Card>
      ))}
      {waiting ? (
        <Card tone="warning">
          <AppText variant="strong">Your application is with a reviewer (simulated).</AppText>
          <AppText variant="small" style={{ color: colors.ink }}>Pull down to check. You keep your current limits until then.</AppText>
        </Card>
      ) : next ? (
        <Card style={styles.gap}>
          <AppText variant="heading" accessibilityRole="header">
            {intro[next][0]}
          </AppText>
          <AppText variant="small" style={{ color: colors.ink }}>
            {intro[next][1]}
          </AppText>
          <AppText variant="small" style={{ color: colors.ink }}>
            You’ll need: {needs[next]}
          </AppText>
          <Button label="Fill in practice examples" tone="quiet" icon="check" onPress={() => fillExamples(next)} hint="Fills the practice codes for you" />
          {steps[next].map((step, si) => (
            <View key={step.title} style={styles.step}>
              <AppText variant="heading" accessibilityRole="header">
                {steps[next].length > 1 ? `${si + 1}. ` : ""}
                {step.title}
              </AppText>
              <AppText variant="small">{step.help}</AppText>
              {step.choices.map((c) => (
                <View key={c} style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel={choiceTitles[c]}>
                  <AppText variant="strong">{choiceTitles[c]}</AppText>
                  {Object.entries(choices[c] ?? {}).map(([option, label]) => (
                    <Pressable
                      key={option}
                      onPress={() => {
                        set(c, option);
                        if (c === "selfie") setCaptured(false);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: value(c) === option }}
                      accessibilityLabel={label}
                      style={[styles.choice, value(c) === option && styles.choiceOn]}
                    >
                      <AppText>{label}</AppText>
                    </Pressable>
                  ))}
                  {c === "selfie" && value("selfie") === "CAMERA" ? <SelfieCamera captured={captured} onCaptured={setCaptured} /> : null}
                  {errors[c] ? (
                    <AppText variant="small" style={{ color: colors.error }}>
                      {errors[c]}
                    </AppText>
                  ) : null}
                </View>
              ))}
              {step.fields.map((name) => {
                const f = fields[next].find((x) => x.name === name)!;
                return (
                  <Field
                    key={f.name}
                    label={f.label}
                    hint={`For example ${f.example}`}
                    value={draft[f.name] ?? ""}
                    onChangeText={(t) => set(f.name, t)}
                    error={errors[f.name]}
                    autoCapitalize={f.name === "alias" || f.name === "street" ? "words" : "characters"}
                    autoCorrect={false}
                    autoComplete="off"
                    keyboardType={f.name === "unit" ? "number-pad" : "default"}
                    maxLength={40}
                  />
                );
              })}
            </View>
          ))}
          <AppText variant="small">A practice code ending in 0000 deliberately simulates a failed check. What you type is not stored.</AppText>
          <FormAlert message={alert} />
          <Button label={action.busy ? "Submitting…" : next === "TIER_3" ? "Submit for review" : "Submit practice details"} icon="shield" disabled={action.busy} onPress={() => void submit(next)} />
        </Card>
      ) : (
        <AppText>You have the highest tier: Tier 3 · Enhanced. Nothing more to do here.</AppText>
      )}
    </Screen>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  gap: { gap: space.md },
  choices: { gap: space.sm },
  choice: { minHeight: TOUCH, justifyContent: "center", paddingHorizontal: space.md, borderRadius: radius.control, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.white },
  choiceOn: { borderColor: colors.emerald, backgroundColor: colors.mint },
  ladder: { gap: space.sm },
  rung: { flexDirection: "row", alignItems: "center", gap: space.sm + 4, paddingVertical: space.xs },
  dot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  dotDone: { backgroundColor: colors.lime, borderColor: colors.lime },
  dotNext: { borderColor: colors.emerald },
  flex: { flex: 1 },
  step: { gap: space.sm, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
});
