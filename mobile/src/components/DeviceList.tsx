import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { components } from "@/lib/api/openapi";
import { useAuth } from "@/lib/auth/AuthProvider";
import type { NativeAuth } from "@/lib/auth/native";
import { useConnectedRead } from "@/lib/auth/useConnectedRead";
import { space, useStyles, type Palette } from "@/theme";

type Device = components["schemas"]["AppDevice"];

const loadDevices = (client: NativeAuth) => client.get<{ items: Device[] }>("/devices");

function when(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${d.toLocaleString("en-GB", { month: "short" })} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// The phones signed in to this account. Revoking one signs it out on its next request.
export function DeviceList() {
  const styles = useStyles(makeStyles);
  const { native } = useAuth();
  const read = useConnectedRead(loadDevices);
  const [busy, setBusy] = useState<string | null>(null);

  const revoke = async (id: string) => {
    if (!native || busy) return;
    setBusy(id);
    try {
      await native.revokeDevice(id);
    } finally {
      setBusy(null);
      read.reload();
    }
  };

  return (
    <Card>
      <AppText variant="heading" accessibilityRole="header">
        Phones signed in
      </AppText>
      {read.status === "error" ? <AppText variant="small">The list could not load. Open this tab again to retry.</AppText> : null}
      {(read.data?.items ?? []).map((d) => (
        <View key={d.id} style={styles.row}>
          <View style={styles.text} accessible accessibilityLabel={`${d.label}${d.current ? ", this phone" : ""}. Last used ${when(d.lastSeenAt)}`}>
            <AppText variant="strong">
              {d.label}
              {d.current ? " · this phone" : ""}
            </AppText>
            <AppText variant="small">Last used {when(d.lastSeenAt)}</AppText>
          </View>
          {d.current ? null : (
            <Button label={busy === d.id ? "Signing out…" : `Sign out ${d.label}`} tone="danger" disabled={busy !== null} onPress={() => revoke(d.id)} />
          )}
        </View>
      ))}
    </Card>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  row: { gap: space.sm, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.sm },
  text: { gap: 2 },
});
