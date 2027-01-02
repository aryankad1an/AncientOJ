"use client";

import { useEffect } from "react";
import { MOVES } from "@/lib/hold";
import { wasPutBack } from "@/lib/reading";

const KEY = "place";

/** How long a page may take to come, in ms. */
const WAIT = 10_000;

const address = () => location.pathname + location.search + location.hash;

/**
 * Puts a reloaded page back where it was scrolled to. The browser does so by
 * itself, but only until the page has loaded, and a page that comes after a
 * spinner is shown a moment later than that: the spinner is too short to scroll.
 */
export function KeptPlace() {
  useEffect(() => {
    const leave = () => {
      try {
        sessionStorage.setItem(KEY, JSON.stringify({ at: address(), y: window.scrollY }));
      } catch {
        // no storage: the browser's own way is what there is
      }
    };
    window.addEventListener("pagehide", leave);
    const stop = putBack();
    return () => {
      window.removeEventListener("pagehide", leave);
      stop?.();
    };
  }, []);
  return null;
}

function kept(): { at: string; y: number } | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

/** Scrolls there once the page is long enough, unless the reader goes somewhere first. */
function putBack() {
  const was = kept();
  if (!was || was.y <= 0 || was.at !== address() || !wasPutBack()) return;
  const done = new AbortController();
  const grown = new ResizeObserver(() => look());
  const stop = () => {
    grown.disconnect();
    clearTimeout(timer);
    done.abort();
  };
  const timer = setTimeout(stop, WAIT);
  const look = () => {
    if (document.documentElement.scrollHeight - window.innerHeight < Math.floor(was.y)) return;
    stop();
    if (Math.abs(window.scrollY - was.y) > 1) window.scrollTo({ top: was.y, behavior: "instant" });
  };
  for (const move of MOVES) window.addEventListener(move, stop, { capture: true, passive: true, signal: done.signal });
  grown.observe(document.body);
  look();
  return stop;
}
