"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Copying a piece of text, and saying so for a moment afterwards. A refused
 * clipboard (an insecure origin, or the reader said no) leaves `done` false,
 * so nothing claims a copy that did not happen. A text that depends on the
 * address is given as a function, and asked for when it is copied.
 */
export function useCopy(text: string | (() => string)) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(typeof text === "string" ? text : text());
      setDone(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setDone(false), 1400);
    } catch {
      // refused — say nothing rather than something untrue
    }
  };

  return { done, copy };
}
