import { CameraView, useCameraPermissions } from "expo-camera";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Screen } from "@/components/ui/Screen";
import { parseAccountQr } from "@/lib/pay";
import { buzz } from "@/lib/useAction";
import { radius, space, useColors, useStyles, type Palette } from "@/theme";

// M8.5: scan another customer's ZubeKobo code with the camera, on this phone. Only the exact ZK1 format is
// accepted; a link or any other code is ignored. Scanning only fills in the number: the name is checked on
// the review step and nothing is paid without the PIN.
export function ScanScreen() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [permission, requestPermission] = useCameraPermissions();
  const [note, setNote] = useState<string | null>(null);
  const done = useRef(false);

  if (!permission) return <Screen>{null}</Screen>;
  if (!permission.granted) {
    return (
      <Screen>
        <AppText variant="title" accessibilityRole="header">
          Scan a QR code
        </AppText>
        <Card>
          <AppText>ZubeKobo needs the camera to read a code. The picture stays on this phone and is never sent or saved.</AppText>
          {permission.canAskAgain ? (
            <Button label="Allow camera" icon="arrowRight" onPress={() => void requestPermission()} />
          ) : (
            <AppText variant="small">Camera access is off for Expo Go. Turn it on in Android Settings, or type the account number instead.</AppText>
          )}
        </Card>
        <Button label="Type the number instead" tone="quiet" onPress={() => router.replace("/send")} />
      </Screen>
    );
  }

  return (
    <Screen>
      <AppText variant="title" accessibilityRole="header">
        Scan a QR code
      </AppText>
      <AppText variant="small">Point the camera at a ZubeKobo account code.</AppText>
      <View style={styles.frame}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={({ data }) => {
            if (done.current) return;
            const number = parseAccountQr(data);
            if (!number) {
              setNote("That isn’t a ZubeKobo account code. Only ZubeKobo codes are read.");
              return;
            }
            done.current = true;
            buzz("success");
            router.replace({ pathname: "/send", params: { number } });
          }}
        />
      </View>
      {note ? (
        <AppText variant="small" style={{ color: colors.warning }} accessibilityLiveRegion="polite">
          {note}
        </AppText>
      ) : null}
      <AppText variant="small">Scanning fills in the number only. You will see the name and approve with your PIN before anything is sent.</AppText>
      <Button label="Type the number instead" tone="quiet" onPress={() => router.replace("/send")} />
    </Screen>
  );
}


const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  frame: { height: 320, borderRadius: radius.panel, overflow: "hidden", backgroundColor: colors.ink, marginVertical: space.sm },
});
