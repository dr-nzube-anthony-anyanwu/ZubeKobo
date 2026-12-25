import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { FormAlert } from "@/components/FormAlert";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { components } from "@/lib/api/openapi.d.ts";
import type { NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { formatKobo, spokenKobo } from "@/lib/money";
import { lagosTime } from "@/lib/records";
import { useAction } from "@/lib/useAction";
import { space, useColors, useStyles, type Palette } from "@/theme";

type Hold = components["schemas"]["Hold"];
const loadHolds = (client: NativeAuth) => client.get<{ items: Hold[] }>("/holds");

const stateWords: Record<Hold["state"], string> = { HELD: "Waiting for a check", SENT: "Checked and sent", REJECTED: "Not sent", CANCELLED: "You cancelled it" };

// M8.5: transfers ZubeKobo Shield held for a person to check, as on the web. The money is reserved, not
// sent; the customer can cancel while it waits. Shown only when there is something to show.
export function HoldsCard({ only }: { only?: "HELD" }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const read = useConnectedRead(loadHolds);
  const action = useAction();
  const [alert, setAlert] = useState<string | null>(null);
  const items = (read.data?.items ?? []).filter((h) => (only ? h.state === only : true)).slice(0, 5);
  if (!items.length) return null;

  const cancel = async (hold: Hold) => {
    const outcome = await action.run(`/holds/${hold.paymentId}/cancel`, undefined, { fallback: "That transfer could not be cancelled." });
    setAlert(outcome.kind === "ok" ? null : outcome.kind === "uncertain" ? "We didn’t hear back. Check again in a moment." : outcome.text);
    read.reload();
  };

  return (
    <Card tone="warning" style={styles.card}>
      <AppText variant="heading" style={{ color: colors.warning }} accessibilityRole="header">
        Shield checks
      </AppText>
      {items.map((h) => (
        <View key={h.paymentId} style={styles.row}>
          <View accessible accessibilityLabel={`${spokenKobo(h.amountKobo)} to ${h.counterparty}. ${stateWords[h.state]}. Held ${lagosTime(h.heldAt)}.`}>
            <AppText variant="strong" style={{ color: colors.ink }}>
              {formatKobo(h.amountKobo)} to {h.counterparty}
            </AppText>
            <AppText variant="small" style={{ color: colors.ink }}>
              {stateWords[h.state]} · {lagosTime(h.heldAt)}
            </AppText>
          </View>
          {h.explanation ? (
            <AppText variant="small" style={{ color: colors.ink }}>
              {h.explanation.updating ? "Writing a plain-words explanation…" : h.explanation.text}
              {!h.explanation.updating ? (h.explanation.source === "MODEL" ? " (checked AI wording)" : " (ZubeKobo’s wording)") : ""}
            </AppText>
          ) : null}
          {h.state === "HELD" ? (
            <Button label="Cancel this transfer" tone="danger" disabled={action.busy} onPress={() => void cancel(h)} hint="The reserved money becomes available again" />
          ) : null}
        </View>
      ))}
      <FormAlert message={alert} />
    </Card>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  card: { gap: space.md },
  row: { gap: space.sm, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.warningLine },
});
