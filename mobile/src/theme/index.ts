// ZubeKobo brand tokens for the phone, from ZubeKobo-Brand/tokens.css, in a light and a dark palette.
// Dark mode follows the brand guide: deep ink surfaces, ivory type and restrained lime (approved by the
// owner on 25 December 2026; contrast figures in docs/Mobile.md). Screens read the active palette with
// useColors() or useStyles(makeStyles); outside this folder only the brand mark and the QR code name raw
// colours, because they must look the same in both modes.

export { dark, light, type Palette } from "./palettes";

/** Families registered in the root layout. Until they load, the system font is used. */
export const fonts = {
  heading: "PlusJakartaSans_800ExtraBold",
  headingBold: "PlusJakartaSans_700Bold",
  body: "Inter_400Regular",
  bodyMedium: "Inter_600SemiBold",
  bodyBold: "Inter_700Bold",
  mono: "JetBrainsMono_500Medium",
} as const;

/** 8 dp rhythm. */
export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 } as const;

export const radius = { control: 14, panel: 24, pill: 999 } as const;

/** Android's recommended minimum touch target. */
export const TOUCH = 48;

export { ThemeProvider, useColors, useStyles, useThemeChoice, type ThemeChoice } from "./ThemeProvider";
