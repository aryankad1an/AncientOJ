"use client";

import {
  createContext,
  useCallback,
  useContext,
  useSyncExternalStore,
  type ReactNode,
} from "react";

type Theme = "light" | "dark";

type Ctx = {
  theme: Theme;
  toggle: () => void;
};

const ThemeCtx = createContext<Ctx>({ theme: "light", toggle: () => {} });

export const useTheme = () => useContext(ThemeCtx);

/** Runs before paint so the first frame is already in the right scheme. */
export const THEME_BOOT = `(function(){try{var t=localStorage.getItem('aoj-theme');if(!t)t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

const EVENT = "aoj-theme";

// <html data-theme> is the source of truth; React just reads it.
const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};

const read = (): Theme =>
  (document.documentElement.getAttribute("data-theme") as Theme) ?? "light";

/** the length of `shift-sweep` in globals.css */
const SWEEP_MS = 300;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribe, read, () => "light" as Theme);

  /**
   * One attribute. `data-shift` stills every element's own transition while it
   * changes (see globals.css). Where the browser can, the two pages are
   * crossfaded as pictures; where it cannot, the change is a single frame.
   */
  const toggle = useCallback(() => {
    const root = document.documentElement;
    const next: Theme = read() === "dark" ? "light" : "dark";

    const apply = () => {
      root.setAttribute("data-theme", next);
      try {
        localStorage.setItem("aoj-theme", next);
      } catch {}
      window.dispatchEvent(new Event(EVENT));
    };

    root.setAttribute("data-shift", "");
    const done = () => root.removeAttribute("data-shift");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!still && typeof document.startViewTransition === "function") {
      document.startViewTransition(apply).finished.finally(done);
    } else {
      apply();
      // as long as the hairline that marks the change takes to cross the page
      window.setTimeout(done, SWEEP_MS);
    }
  }, []);

  return <ThemeCtx.Provider value={{ theme, toggle }}>{children}</ThemeCtx.Provider>;
}
