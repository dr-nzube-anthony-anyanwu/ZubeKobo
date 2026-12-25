import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Card } from "@/components/ui/Card";
import { buzz } from "@/lib/useAction";
import { radius, space, TOUCH, useStyles, useThemeChoice, type Palette, type ThemeChoice } from "@/theme";

const choices: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "Phone setting" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

// Light, dark or the phone's own setting (the default). Stored on this phone only.
export function AppearanceSetting() {
  const styles = useStyles(makeStyles);
  const { choice, setChoice } = useThemeChoice();
  return (
    <Card>
      <AppText variant="heading" accessibilityRole="header">
        Appearance
      </AppText>
      <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Appearance">
        {choices.map((c) => (
          <Pressable
            key={c.value}
            onPress={() => {
              buzz("tap");
              setChoice(c.value);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: choice === c.value }}
            accessibilityLabel={c.label}
            style={[styles.option, choice === c.value && styles.on]}
          >
            <AppText variant="strong" style={choice === c.value ? styles.onText : undefined}>
              {c.label}
            </AppText>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    row: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
    option: {
      flexGrow: 1,
      minHeight: TOUCH,
      paddingHorizontal: space.md,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.control,
      borderWidth: 1.5,
      borderColor: colors.line,
      backgroundColor: colors.white,
    },
    on: { borderColor: colors.emerald, backgroundColor: colors.mint },
    onText: { color: colors.ink },
  });
