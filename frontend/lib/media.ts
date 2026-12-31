"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Whether the window answers to a media query, kept up as it changes. The server takes it that it does. */
export function useMedia(query: string): boolean {
  const watch = useCallback((update: () => void) => {
    const list = window.matchMedia(query);
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return useSyncExternalStore(watch, () => window.matchMedia(query).matches, () => true);
}

/** Whether the window is as narrow as a phone's; the same width as in globals.css. */
export const usePhone = () => !useMedia("(min-width: 540px)");
