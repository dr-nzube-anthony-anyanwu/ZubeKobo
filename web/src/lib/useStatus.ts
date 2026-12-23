import { useCallback, useRef, useState } from "react";
import type { Tone } from "@/components/Status";

/** A message plus focus management for the screen's single live region. */
export function useStatus() {
  const ref = useRef<HTMLParagraphElement>(null);
  const [state, setState] = useState<{ message: string; tone: Tone }>({ message: "", tone: "info" });
  const say = useCallback((message: string, tone: Tone = "error") => {
    setState({ message, tone });
    if (message) requestAnimationFrame(() => ref.current?.focus());
  }, []);
  return { ref, ...state, say };
}
