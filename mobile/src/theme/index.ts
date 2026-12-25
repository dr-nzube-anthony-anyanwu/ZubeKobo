// ZubeKobo brand tokens for the phone, from ZubeKobo-Brand/tokens.css. Light only for now: dark mode
// waits until every screen has been checked in it, as on the web.

export const colors = {
  emerald: "#063F36",
  lime: "#C1F446",
  leaf: "#9BD91F",
  /** Pale lime for selected and success backgrounds, always with dark text. */
  mint: "#EAF7C8",
  ivory: "#FAF8F2",
  ink: "#082F29",
  white: "#FFFFFF",
  muted: "#49655D",
  line: "#D4E1D9",
  warning: "#854300",
  warningBg: "#FFF4E5",
  error: "#A52B33",
  errorBg: "#FCECEE",
  focus: "#2069BE",
  /** Ivory at reduced strength for secondary text on emerald (contrast 7.9:1). */
  onEmeraldMuted: "#C9D6CF",
} as const;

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
