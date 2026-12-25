import * as SecureStore from "expo-secure-store";
import * as SystemUI from "expo-system-ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";

import { dark, light, type Palette } from "./palettes";

// Which palette the app uses: the phone's setting by default, or Light or Dark chosen in Profile. The
// choice is a plain preference, kept with the app's other small settings; it is not a secret.
export type ThemeChoice = "system" | "light" | "dark";

const KEY = "zubekobo.theme";

type ThemeValue = { colors: Palette; choice: ThemeChoice; setChoice: (choice: ThemeChoice) => void };

const ThemeContext = createContext<ThemeValue>({ colors: light, choice: "system", setChoice: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [choice, setChoiceState] = useState<ThemeChoice>("system");

  useEffect(() => {
    let live = true;
    SecureStore.getItemAsync(KEY)
      .then((stored) => {
        if (live && (stored === "light" || stored === "dark")) setChoiceState(stored);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const colors = (choice === "system" ? system : choice) === "dark" ? dark : light;

  // The window behind the app (seen during transitions and the keyboard) follows the palette.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.ivory).catch(() => {});
  }, [colors]);

  const setChoice = useCallback((next: ThemeChoice) => {
    setChoiceState(next);
    (next === "system" ? SecureStore.deleteItemAsync(KEY) : SecureStore.setItemAsync(KEY, next)).catch(() => {});
  }, []);

  const value = useMemo(() => ({ colors, choice, setChoice }), [colors, choice, setChoice]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** The active palette. */
export function useColors(): Palette {
  return useContext(ThemeContext).colors;
}

export function useThemeChoice(): Omit<ThemeValue, "colors"> {
  const { choice, setChoice } = useContext(ThemeContext);
  return { choice, setChoice };
}

// Styles built from a palette, made once per palette and reused by every screen that asks.
const cache = new WeakMap<(colors: Palette) => unknown, Map<Palette, unknown>>();

/** A component's styles for the active palette: pass a makeStyles function defined outside the component. */
export function useStyles<T>(make: (colors: Palette) => T): T {
  const colors = useColors();
  let byPalette = cache.get(make);
  if (!byPalette) {
    byPalette = new Map();
    cache.set(make, byPalette);
  }
  if (!byPalette.has(colors)) byPalette.set(colors, make(colors));
  return byPalette.get(colors) as T;
}
