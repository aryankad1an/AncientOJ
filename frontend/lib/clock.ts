/** The time an animation is drawn from. */
"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const STILL = "(prefers-reduced-motion: reduce)";
const watch = (changed: () => void) => {
  const query = window.matchMedia(STILL);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

/**
 * Seconds since it was first drawn, leaving out any the page was not looked at;
 * or null for somebody who asked for no motion, who is shown one still.
 */
export function useClock(): number | null {
  const still = useSyncExternalStore(watch, () => window.matchMedia(STILL).matches, () => false);
  const [t, setT] = useState(0);
  useEffect(() => {
    if (still) return;
    let last: number | undefined;
    let next = requestAnimationFrame(function tick(now) {
      const step = last === undefined ? 0 : Math.min(now - last, 50) / 1000;
      last = now;
      setT((was) => was + step);
      next = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(next);
  }, [still]);
  return still ? null : t;
}

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
/** How far through `[from, from + long]` a time is, 0 to 1. */
export const through = (t: number, from: number, long: number) => clamp((t - from) / long);
/** Starts and stops with no jolt. */
export const ease = (u: number) => u * u * u * (u * (6 * u - 15) + 10);
export const settle = (u: number) => 1 - (1 - u) ** 3;
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;
