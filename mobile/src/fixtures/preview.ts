// The only state in the M8.1 preview: a pure reducer over fixture data. No network, no storage,
// no payment engine. A hold reserves money (available goes down, held goes up); it is never a debit.

import { AVAILABLE_KOBO, PREVIEW_HOLD_KOBO, SAVED_KOBO } from "./story.ts";

/** Development fixtures for screen states. A connected build replaces this whole module. */
export type FixtureStatus = "ready" | "loading" | "empty" | "error";

export type PreviewState = {
  status: FixtureStatus;
  held: boolean;
  hidden: boolean;
};

export type PreviewAction =
  | { type: "hold" }
  | { type: "cancelHold" }
  | { type: "toggleHidden" }
  | { type: "setStatus"; status: FixtureStatus }
  | { type: "retry" }
  | { type: "reset" };

export const initialPreview: PreviewState = { status: "ready", held: false, hidden: false };

export function previewReducer(state: PreviewState, action: PreviewAction): PreviewState {
  switch (action.type) {
    case "hold":
      // One reservation at a time: a second tap, or a tap from another tab, changes nothing.
      if (state.status !== "ready" || state.held) return state;
      return { ...state, held: true };
    case "cancelHold":
      if (!state.held) return state;
      return { ...state, held: false };
    case "toggleHidden":
      return { ...state, hidden: !state.hidden };
    case "setStatus":
      // Showing a loading, empty or error screen drops any preview hold, as a reload would.
      return action.status === "ready" ? { ...state, status: "ready" } : { ...state, status: action.status, held: false };
    case "retry":
      return { ...state, status: "ready" };
    case "reset":
      return initialPreview;
  }
}

export type PreviewTotals = { availableKobo: number; heldKobo: number; savedKobo: number };

export function totalsOf(state: PreviewState): PreviewTotals {
  const heldKobo = state.held ? PREVIEW_HOLD_KOBO : 0;
  return { availableKobo: AVAILABLE_KOBO - heldKobo, heldKobo, savedKobo: SAVED_KOBO };
}
