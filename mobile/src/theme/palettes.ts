// The two approved palettes (light: the brand tokens; dark: approved 25 December 2026).

export type Palette = {
  /** Page background. */
  ivory: string;
  /** Cards, lists and the tab bar. */
  white: string;
  /** Inputs, review rows and other surfaces inside a card. */
  raised: string;
  /** Body and heading text. */
  ink: string;
  /** Hints, labels and times. */
  muted: string;
  /** Icons, links, quiet buttons and selected outlines. */
  emerald: string;
  /** The wallet card, Welcome and the lock screen: always dark, with light text on it. */
  wallet: string;
  /** Text and outlines on the wallet surface. */
  onWallet: string;
  /** Secondary text on the wallet surface. */
  onEmeraldMuted: string;
  /** Dividers on the wallet surface. */
  walletLine: string;
  /** Primary buttons, the tier pill and progress: the same lime in both palettes. */
  lime: string;
  /** Text and icons on lime: always dark. */
  onLime: string;
  leaf: string;
  /** Selected and success backgrounds. */
  mint: string;
  /** Dividers (decorative). */
  line: string;
  /** Text field outlines (at least 3:1 against their surface). */
  field: string;
  warning: string;
  warningBg: string;
  warningLine: string;
  error: string;
  errorBg: string;
  errorLine: string;
  focus: string;
  /** Pressed-state ripples. */
  limeRipple: string;
  walletRipple: string;
  /** Third bar colour in charts. */
  chartThird: string;
  scheme: "light" | "dark";
};

export const light: Palette = {
  ivory: "#FAF8F2",
  white: "#FFFFFF",
  raised: "#FAF8F2",
  ink: "#082F29",
  muted: "#49655D",
  emerald: "#063F36",
  wallet: "#063F36",
  onWallet: "#FAF8F2",
  onEmeraldMuted: "#C9D6CF",
  walletLine: "#2F6A5F",
  lime: "#C1F446",
  onLime: "#082F29",
  leaf: "#9BD91F",
  mint: "#EAF7C8",
  line: "#D4E1D9",
  field: "#D4E1D9",
  warning: "#854300",
  warningBg: "#FFF4E5",
  warningLine: "#F0C78A",
  error: "#A52B33",
  errorBg: "#FCECEE",
  errorLine: "#E7B7BC",
  focus: "#2069BE",
  limeRipple: "#A9DB2E",
  walletRipple: "#0B5A4D",
  chartThird: "#8AA79E",
  scheme: "light",
};

export const dark: Palette = {
  ivory: "#071F1B",
  white: "#0D2A24",
  raised: "#143630",
  ink: "#F3F0E8",
  muted: "#A8BCB4",
  emerald: "#B7E86A",
  wallet: "#0B4A3F",
  onWallet: "#F3F0E8",
  onEmeraldMuted: "#C9D6CF",
  walletLine: "#2F6A5F",
  lime: "#C1F446",
  onLime: "#082F29",
  leaf: "#9BD91F",
  mint: "#22401D",
  line: "#2A5047",
  field: "#6B9185",
  warning: "#F5B969",
  warningBg: "#3A2A12",
  warningLine: "#6B4C1E",
  error: "#F49A9F",
  errorBg: "#3E1C21",
  errorLine: "#7A3A42",
  focus: "#8CB8F2",
  limeRipple: "#A9DB2E",
  walletRipple: "#145C50",
  chartThird: "#6B9185",
  scheme: "dark",
};
