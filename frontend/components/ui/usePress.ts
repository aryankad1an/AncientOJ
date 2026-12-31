"use client";

import { useEffect, useRef, useState } from "react";

/** A press is always seen to be answered: work that comes back sooner is shown for this long. */
const LEAST_MS = 450;

/**
 * What every button does with a press. Work that takes time is handed back as
 * a promise, and the button shows it is under way until that settles; a second
 * press meanwhile does nothing. Its word stays as it is, and so does its size.
 * `busy` is for work that is known elsewhere, such as a form's, and shows the
 * same.
 */
export function usePress(act?: () => unknown, busy = false) {
  const [going, setGoing] = useState(false);
  const [shown, setShown] = useState(false);
  const since = useRef(0);
  const working = busy || going;
  if (working && !shown) setShown(true);

  useEffect(() => {
    if (working) {
      since.current = performance.now();
      return;
    }
    if (!shown) return;
    const timer = setTimeout(() => setShown(false), Math.max(0, since.current + LEAST_MS - performance.now()));
    return () => clearTimeout(timer);
  }, [working, shown]);

  const press = () => {
    if (working) return;
    const done = act?.();
    if (!(done instanceof Promise)) return;
    setGoing(true);
    // what went wrong is still whoever's it was to say
    void done.finally(() => setGoing(false));
  };

  return { press, working, shown };
}
