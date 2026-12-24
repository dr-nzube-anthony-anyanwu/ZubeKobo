import { View } from "react-native";
import Svg, { Path } from "react-native-svg";

// The approved ZK mark (ZubeKobo-Brand/assets/mark.svg and mark-inverse.svg), drawn natively.
// "light" is for ivory or white surfaces, "dark" for emerald.
export function BrandMark({ width = 100, tone = "light" }: { width?: number; tone?: "light" | "dark" }) {
  const z = tone === "dark" ? "#FAF8F2" : "#063F36";
  const k = tone === "dark" ? "#C1F446" : "#9BD91F";
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="ZubeKobo">
      <Svg width={width} height={(width * 64) / 100} viewBox="0 0 100 64">
        <Path fill={z} d="M15 1H69L30 47H49L60 62H0L39 16H4Z" />
        <Path fill={k} d="M78 1H98L71 33L93 62H71L50 33Z" />
      </Svg>
    </View>
  );
}
