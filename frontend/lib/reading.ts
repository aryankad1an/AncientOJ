"use client";

import { useEffect, useState } from "react";

/** Whether the page the browser loaded was reloaded, or come back to from another site. */
export function wasPutBack(): boolean {
  const entry = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (!entry || (entry.type !== "reload" && entry.type !== "back_forward")) return false;
  return new URL(entry.name).pathname === location.pathname;
}

let asked = false;

/**
 * Whether this page is to be left where it was scrolled to (`KeptPlace`), and
 * not taken to the part its address names. It is so of the first page shown
 * alone, and only once: what is gone to from there was gone to by a link.
 */
export function isPutBack(): boolean {
  if (asked) return false;
  asked = true;
  return wasPutBack();
}

/** The id a link leads to on the page it is on, or nothing. */
function namedBy(e: MouseEvent): string {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return "";
  const link = (e.target as Element).closest?.<HTMLAnchorElement>("a[href*='#']");
  return link && link.pathname === location.pathname ? link.hash.slice(1) : "";
}

/**
 * The part of the page the address names, on arrival and each time a link names
 * one, even the same one again. A new object each time, so an effect can follow it.
 */
export function useNamedPart(): { id: string } | null {
  const [named, setNamed] = useState<{ id: string } | null>(null);
  useEffect(() => {
    const name = (id: string) => id && setNamed({ id });
    const fromAddress = () => name(location.hash.slice(1));
    // the router changes the address without a word to the page, so a click is heard for itself
    const clicked = (e: MouseEvent) => name(namedBy(e));
    fromAddress();
    window.addEventListener("hashchange", fromAddress);
    document.addEventListener("click", clicked);
    return () => {
      window.removeEventListener("hashchange", fromAddress);
      document.removeEventListener("click", clicked);
    };
  }, []);
  return named;
}

/** How far down the window a part has to begin to be the one being read. */
const LINE = 0.3;

/** Which of these parts of the page is being read: the last to have begun, or the last of all at the end of the page. */
export function useReading(ids: string[]): string {
  const [at, setAt] = useState("");
  const key = ids.join(" ");
  useEffect(() => {
    const parts = key.split(" ");
    let frame = 0;
    const look = () => {
      frame = 0;
      const { scrollHeight, clientHeight } = document.documentElement;
      const end = scrollHeight > clientHeight && window.scrollY + clientHeight >= scrollHeight - 2;
      const begun = parts.filter((id) => {
        const box = document.getElementById(id)?.getBoundingClientRect();
        return box && box.top <= window.innerHeight * LINE;
      });
      setAt((end ? parts : begun).at(-1) ?? parts[0]);
    };
    const later = () => (frame ||= requestAnimationFrame(look));
    later();
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
    };
  }, [key]);
  return at;
}
