import { View, type ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";

import { iconPaths as paths, type IconName } from "@/components/ui/iconNames";
import { useColors } from "@/theme";

export type { IconName };

// The web app's hand-drawn stroke icons (web/src/components/Icon.tsx), on the same 24 dp grid.
// Icons always sit beside a text label, so they are hidden from TalkBack.



export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: ColorValue }) {
  const ink = useColors().ink;
  return (
    <View aria-hidden style={{ pointerEvents: "none" }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <Path d={paths[name]} />
      </Svg>
    </View>
  );
}
