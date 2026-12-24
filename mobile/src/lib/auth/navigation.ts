import { router } from "expo-router";

/** After signing in, the wallet becomes the only screen, so Back leaves the app instead of reopening a form. */
export function enterWallet(): void {
  if (router.canDismiss()) router.dismissAll();
  router.replace("/home");
}

/** After signing out or exiting, start again from Welcome with nothing behind it. */
export function returnToStart(path: "/" | "/session-ended" = "/"): void {
  if (router.canDismiss()) router.dismissAll();
  router.replace(path);
}
