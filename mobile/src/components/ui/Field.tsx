import { useState, type ComponentRef, type Ref } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { fonts, radius, space, TOUCH, useColors, useStyles, type Palette } from "@/theme";

type Props = Omit<TextInputProps, "style" | "secureTextEntry"> & {
  label: string;
  hint?: string;
  error?: string;
  /** A password field: hidden by default with a Show button. */
  secret?: boolean;
  ref?: Ref<ComponentRef<typeof TextInput>>;
};

// A labelled text field with its hint and error spoken by TalkBack. Font scaling stays on.
export function Field({ label, hint, error, secret, ref, ...input }: Props) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const spoken = [label, error ? `Error: ${error}` : null].filter(Boolean).join(". ");

  return (
    <View style={styles.wrap}>
      <AppText variant="strong" aria-hidden>
        {label}
      </AppText>
      {hint ? (
        <AppText variant="small" aria-hidden>
          {hint}
        </AppText>
      ) : null}
      <View style={[styles.box, focused && styles.focused, !!error && styles.invalid]}>
        <TextInput
          {...input}
          ref={ref}
          accessibilityLabel={spoken}
          accessibilityHint={hint}
          secureTextEntry={secret && !shown}
          autoCapitalize={secret ? "none" : input.autoCapitalize}
          autoCorrect={secret ? false : input.autoCorrect}
          placeholderTextColor={colors.muted}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
          style={styles.input}
        />
        {secret ? (
          <Pressable
            onPress={() => setShown((s) => !s)}
            accessibilityRole="switch"
            accessibilityLabel={`Show ${label.toLowerCase()}`}
            accessibilityState={{ checked: shown }}
            style={styles.toggle}
          >
            <AppText variant="strong" style={{ color: colors.emerald }}>
              {shown ? "Hide" : "Show"}
            </AppText>
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText variant="small" style={styles.error} aria-hidden>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  wrap: { gap: space.xs },
  box: {
    minHeight: TOUCH + 4,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.field,
    borderRadius: radius.control,
    marginTop: space.xs,
  },
  focused: { borderColor: colors.focus },
  invalid: { borderColor: colors.error },
  input: {
    flex: 1,
    minHeight: TOUCH,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 16,
  },
  toggle: { minHeight: TOUCH, minWidth: TOUCH + 16, alignItems: "center", justifyContent: "center", paddingHorizontal: space.sm },
  error: { color: colors.error },
});
