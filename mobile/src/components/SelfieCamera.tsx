import { CameraView, useCameraPermissions } from "expo-camera";
import { useRef } from "react";
import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { radius, space, useColors } from "@/theme";

type Props = { captured: boolean; onCaptured: (captured: boolean) => void };

// M8.8: the practice selfie step with the phone's front camera, as on the web. "Take picture" only freezes
// the preview: no photo file is made, nothing is saved, and nothing is sent. ZubeKobo receives the choice
// "camera", never an image; no face matching takes place.
export function SelfieCamera({ captured, onCaptured }: Props) {
  const colors = useColors();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);

  if (!permission) return null;
  if (!permission.granted) {
    return (
      <View style={styles.gap}>
        <AppText variant="small" style={{ color: colors.ink }}>
          The camera is used on this phone only. The picture is never saved or sent.
        </AppText>
        {permission.canAskAgain ? (
          <Button label="Allow camera" icon="arrowRight" onPress={() => void requestPermission()} />
        ) : (
          <AppText variant="small">Camera access is off for Expo Go. Turn it on in Android Settings, or choose a sample portrait.</AppText>
        )}
      </View>
    );
  }

  return (
    <View style={styles.gap}>
      <View style={[styles.frame, { backgroundColor: colors.wallet }]}>
        <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="front" />
      </View>
      <AppText variant="small" style={{ color: colors.ink }} accessibilityLiveRegion="polite">
        {captured ? "Picture taken. It stays on this screen only and is gone when you leave." : "Centre your face, then take the picture."}
      </AppText>
      {captured ? (
        <Button
          label="Retake"
          tone="secondary"
          onPress={() => {
            void camera.current?.resumePreview();
            onCaptured(false);
          }}
        />
      ) : (
        <Button
          label="Take picture"
          icon="check"
          onPress={() => {
            void camera.current?.pausePreview();
            onCaptured(true);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  frame: { height: 280, borderRadius: radius.panel, overflow: "hidden" },
});
