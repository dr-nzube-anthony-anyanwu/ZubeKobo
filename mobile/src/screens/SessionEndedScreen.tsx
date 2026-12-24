import { router } from "expo-router";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Screen } from "@/components/ui/Screen";
import { returnToStart } from "@/lib/auth/navigation";

// Where the app lands when a session ends without the customer signing out (expiry or revocation in M8.3).
export function SessionEndedScreen() {
  return (
    <Screen edges={["top", "left", "right", "bottom"]}>
      <Card>
        <AppText variant="title" accessibilityRole="header">
          You have been signed out
        </AppText>
        <AppText>For your security your session has ended. Sign in again to continue. Nothing in your wallet has changed.</AppText>
        <Button label="Sign in" icon="arrowRight" onPress={() => router.replace("/sign-in")} />
        <Button label="Back to start" tone="quiet" onPress={() => returnToStart()} />
      </Card>
    </Screen>
  );
}
