"use client";

import { useEffect, useState } from "react";

/** How long an opening row waits for what it opens onto before it opens on the spinner instead. */
const PATIENCE = 200;

/**
 * Whether it has ever been so. What is made or fetched once something opens
 * stays after that, so it survives the fold, and with it a draft written in it.
 */
export function useEver(so: boolean) {
  const [ever, setEver] = useState(so);
  if (so && !ever) setEver(true);
  return ever;
}

/**
 * Whether an open row has unfolded yet. It waits for what it opens onto to be
 * there and laid out: content landing part-way through moves the rest of the
 * way in one frame.
 */
export function useUnfolded(open: boolean, ready: boolean) {
  const [done, setDone] = useState(open && ready);

  useEffect(() => {
    if (!open || done) return;
    if (ready) {
      const frame = requestAnimationFrame(() => setDone(true));
      return () => cancelAnimationFrame(frame);
    }
    const timer = setTimeout(() => setDone(true), PATIENCE);
    return () => clearTimeout(timer);
  }, [open, ready, done]);

  return open && done;
}
