import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { FormAlert } from "@/components/FormAlert";
import { SelfieCamera } from "@/components/SelfieCamera";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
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

  const submit = async (tier: Tier) => {
    const found: Record<string, string> = {};
    for (const f of fields[tier]) if (!(draft[f.name] ?? "").trim()) found[f.name] = `Enter the ${f.label.toLowerCase()}, for example ${f.example}.`;
    for (const c of choiceFor[tier]) if (!draft[c]) found[c] = "Choose one.";
    if (tier === "TIER_2" && draft.selfie === "CAMERA" && !captured) found.selfie = "Take the picture first, or choose a sample portrait.";
    setErrors(found);
    if (Object.keys(found).length) return;
    const practice: Record<string, string> = {};
    for (const f of fields[tier]) practice[f.name] = (draft[f.name] ?? "").trim();
    for (const c of choiceFor[tier]) practice[c] = draft[c] ?? "";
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
      <Card>
        <AppText variant="label">Your tier</AppText>
        <AppText variant="heading">{tierNames[v.tier] ?? v.tier}</AppText>
        {v.lastOutcome === "REJECTED" && v.lastReason ? (
          <AppText variant="small">Last check not approved: {reasonText[v.lastReason] ?? v.lastReason}.</AppText>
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
          {fields[next].map((f) => (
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
          ))}
          {choiceFor[next].map((c) => (
            <View key={c} style={styles.choices} accessibilityRole="radiogroup">
              <AppText variant="strong">{c === "documentType" ? "Practice ID type" : c === "selfie" ? "Selfie step" : "Practice bill type"}</AppText>
              {Object.entries(choices[c] ?? {}).map(([value, label]) => (
                <Pressable
                  key={value}
                  onPress={() => {
                    set(c, value);
                    if (c === "selfie") setCaptured(false);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: draft[c] === value }}
                  accessibilityLabel={label}
                  style={[styles.choice, draft[c] === value && styles.choiceOn]}
                >
                  <AppText>{label}</AppText>
                </Pressable>
              ))}
              {c === "selfie" && draft.selfie === "CAMERA" ? <SelfieCamera captured={captured} onCaptured={setCaptured} /> : null}
              {errors[c] ? (
                <AppText variant="small" style={{ color: colors.error }}>
                  {errors[c]}
                </AppText>
              ) : null}
            </View>
          ))}
          <AppText variant="small">A practice code ending in 0000 deliberately simulates a failed check. What you type is not stored.</AppText>
          <FormAlert message={alert} />
          <Button label={action.busy ? "Submitting…" : next === "TIER_3" ? "Submit for review" : "Submit practice details"} icon="shield" disabled={action.busy} onPress={() => void submit(next)} />
        </Card>
      ) : (
        <AppText>You have the highest tier.</AppText>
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
});
