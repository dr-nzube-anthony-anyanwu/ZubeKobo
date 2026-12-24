import { useWindowDimensions } from "react-native";

/** Font scale from which layouts switch to one column (Android's larger font sizes start around 1.15–1.3). */
export const LARGE_TEXT_SCALE = 1.3;

/** True when the phone's font size is large enough that side-by-side layouts would split words. */
export function useLargeText(): boolean {
  const { fontScale } = useWindowDimensions();
  return fontScale >= LARGE_TEXT_SCALE;
}
