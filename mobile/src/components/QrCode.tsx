import makeQr from "qrcode-generator";
import { useMemo } from "react";
import { View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

// Dark modules on white in both themes, so every scanner reads it.
const QR_LIGHT = "#FFFFFF";
const QR_DARK = "#082F29";

/**
 * A QR code drawn on the phone (the web's generator and format; no image service). One path of dark
 * squares inside a quiet zone, so any scanner reads it.
 */
export function QrCode({ text, label, size = 200 }: { text: string; label: string; size?: number }) {
  const { count, path } = useMemo(() => {
    const qr = makeQr(0, "M");
    qr.addData(text);
    qr.make();
    const modules = qr.getModuleCount();
    let d = "";
    for (let row = 0; row < modules; row++) {
      for (let col = 0; col < modules; col++) {
        if (qr.isDark(row, col)) d += `M${col + 4} ${row + 4}h1v1h-1z`;
      }
    }
    return { count: modules + 8, path: d };
  }, [text]);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox={`0 0 ${count} ${count}`} aria-hidden>
        <Rect width={count} height={count} fill={QR_LIGHT} />
        <Path d={path} fill={QR_DARK} />
      </Svg>
    </View>
  );
}
