import { View, type ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";

import { colors } from "@/theme";

// The web app's hand-drawn stroke icons (web/src/components/Icon.tsx), on the same 24 dp grid.
// Icons always sit beside a text label, so they are hidden from TalkBack.
const paths = {
  send: "M7 17 17 7M9 7h8v8",
  bill: "M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5",
  save: "M5 11a7 6 0 0 1 13-2h2v4l-2 1v3h-3v-2h-4v2H8v-3c-2-1-3-2-3-3zM9 7.5c1-.4 2.2-.5 3.4-.3M15.5 10.5h.01",
  bolt: "M13 2 5 14h6l-1 8 8-12h-6z",
  shield: "M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6zM9 12l2 2 4-4",
  check: "M5 12.5 10 17 19 7",
  chart: "M4 20h16M7 16v-5M12 16V7M17 16v-8",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  eyeOff:
    "M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2",
  home: "M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10",
  arrowRight: "M5 12h14M13 6l6 6-6 6",
  arrowDown: "M12 5v14M6 13l6 6 6-6",
  laptop: "M5 6h14v9H5zM3 18h18",
  logout: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4.5-6 8-6s7 2 8 6",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22, color = colors.ink }: { name: IconName; size?: number; color?: ColorValue }) {
  return (
    <View aria-hidden style={{ pointerEvents: "none" }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <Path d={paths[name]} />
      </Svg>
    </View>
  );
}
