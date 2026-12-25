// Where the app finds the Java service in connected mode. Set only by starting Metro with
// EXPO_PUBLIC_ZUBEKOBO_API (see mobile/README.md). Until hosting exists, only loopback is accepted: the
// phone reaches the laptop's 127.0.0.1:8080 through `adb reverse` over USB, so nothing listens on Wi-Fi.

const LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost):[0-9]{2,5}$/;

export function apiBase(raw: string | undefined): string | null {
  const value = raw?.trim();
  return value && LOOPBACK.test(value) ? value : null;
}

export const API_BASE = apiBase(process.env.EXPO_PUBLIC_ZUBEKOBO_API);
