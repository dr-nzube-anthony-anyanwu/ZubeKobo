import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { usePreview } from "@/fixtures/PreviewProvider";
import { space, useColors } from "@/theme";

// Shows the loading, empty or error fixture chosen in Profile (development only), or the screen itself.
export function FixtureGate({ children }: { children: ReactNode }) {
  const colors = useColors();
  const { state, dispatch } = usePreview();
  const retry = () => dispatch({ type: "retry" });

  if (state.status === "loading") {
    return (
      <Card accessible accessibilityLabel="Loading your sample wallet" accessibilityLiveRegion="polite">
        <View style={styles.row}>
          <ActivityIndicator color={colors.emerald} />
          <AppText>Loading your sample wallet…</AppText>
        </View>
        <Button label="Stop and show sample data" tone="quiet" onPress={retry} />
      </Card>
    );
  }
  if (state.status === "empty") {
    return (
      <Card>
        <AppText variant="heading">Nothing here yet</AppText>
        <AppText variant="small">This sample wallet has no activity to show.</AppText>
        <Button label="Restore sample data" onPress={retry} />
      </Card>
    );
  }
  if (state.status === "error") {
    return (
      <Card tone="warning" accessibilityLiveRegion="polite">
        <AppText variant="heading" style={{ color: colors.warning }}>
          The sample wallet could not load
        </AppText>
        <AppText variant="small" style={{ color: colors.ink }}>
          Nothing has changed. Try again to load the sample data.
        </AppText>
        <Button label="Retry" icon="arrowRight" onPress={retry} />
      </Card>
    );
  }
  return <>{children}</>;
}

const styles = StyleSheet.create({ row: { flexDirection: "row", alignItems: "center", gap: space.sm + 4 } });
