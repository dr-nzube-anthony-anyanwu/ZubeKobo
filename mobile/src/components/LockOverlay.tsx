import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { BrandMark } from "@/components/ui/BrandMark";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { useAppLock } from "@/lib/appLock";
import { useAuth } from "@/lib/auth/AuthProvider";
import { returnToStart } from "@/lib/auth/navigation";
import { space, useStyles, type Palette } from "@/theme";

// M8.6: covers the whole app while it is locked. It asks for the fingerprint at once; "Sign out instead"
// is always there, so a failed sensor never traps anyone. Balances stay hidden underneath.
export function LockOverlay() {
  const styles = useStyles(makeStyles);
  const { locked, unlock } = useAppLock();
  const { client, session, setSession } = useAuth();
  const [failed, setFailed] = useState(false);

  // Ask at once when the lock appears; the answer arrives later, so no state changes during the effect.
  useEffect(() => {
    if (!locked) return;
    let live = true;
    void unlock().then((ok) => live && setFailed(!ok));
    return () => {
      live = false;
    };
  }, [locked, unlock]);

  if (!locked) return null;
  return (
    <View style={styles.cover} accessibilityViewIsModal importantForAccessibility="yes">
      <BrandMark width={96} tone="dark" />
      <AppText variant="title" style={styles.title} accessibilityRole="header">
        ZubeKobo is locked
      </AppText>
      <AppText style={styles.text}>Unlock with your fingerprint or face to continue.</AppText>
      {failed ? <AppText style={styles.text}>That didn’t unlock. Try again, or sign out and sign in with your password.</AppText> : null}
      <View style={styles.buttons}>
        <Button label="Unlock" icon="lock" onPress={() => void unlock().then((ok) => setFailed(!ok))} />
        <Button
          label="Sign out instead"
          tone="onDark"
          onPress={() => {
            if (session) void client.signOut(session).catch(() => {});
            setSession(null);
            returnToStart("/");
          }}
        />
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  cover: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.wallet, alignItems: "center", justifyContent: "center", padding: space.lg, gap: space.md, zIndex: 100, elevation: 100 },
  title: { color: colors.onWallet, textAlign: "center" },
  text: { color: colors.onEmeraldMuted, textAlign: "center" },
  buttons: { alignSelf: "stretch", gap: space.sm, marginTop: space.md },
});
