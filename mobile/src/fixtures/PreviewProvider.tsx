import { createContext, useContext, useMemo, useReducer, type ReactNode } from "react";

import { initialPreview, previewReducer, totalsOf, type PreviewAction, type PreviewState, type PreviewTotals } from "@/fixtures/preview";

// The isolated fixture provider. Every tab reads this one shared state, so a hold made in Payments
// shows on Home at once. It has no network, storage or payment engine, and a connected build will
// replace it rather than extend it.

type PreviewValue = { state: PreviewState; totals: PreviewTotals; dispatch: (action: PreviewAction) => void };

const PreviewContext = createContext<PreviewValue | null>(null);

export function PreviewProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(previewReducer, initialPreview);
  const value = useMemo(() => ({ state, totals: totalsOf(state), dispatch }), [state]);
  return <PreviewContext.Provider value={value}>{children}</PreviewContext.Provider>;
}

export function usePreview(): PreviewValue {
  const value = useContext(PreviewContext);
  if (!value) throw new Error("usePreview must be used inside PreviewProvider");
  return value;
}
