import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { useAuth } from "@/lib/auth/AuthProvider";
import { practiceOutcomes } from "@/lib/auth/practice";
import { colors, radius, space, TOUCH } from "@/theme";

// Development builds only: choose what the practice client answers, to try each error screen.
export function OutcomePicker() {
  const { outcome, setOutcome } = useAuth();
  if (!__DEV__) return null;
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Practice outcome, development only">
      <AppText variant="label">Practice outcome (development)</AppText>
      <View style={styles.row}>
        {practiceOutcomes.map((o) => {
          const selected = o.outcome === outcome;
          return (
            <Pressable
              key={o.outcome}
              onPress={() => setOutcome(o.outcome)}
              accessibilityRole="radio"
              accessibilityLabel={o.label}
              accessibilityState={{ checked: selected }}
              style={[styles.chip, selected && styles.selected]}
            >
              <AppText variant="small" style={{ color: selected ? colors.ink : colors.emerald }}>
                {o.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.md },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  chip: {
    minHeight: TOUCH,
    justifyContent: "center",
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  selected: { backgroundColor: colors.lime, borderColor: colors.lime },
});
