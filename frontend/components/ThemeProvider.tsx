"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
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

/** As long as the crossfade in `globals.css` runs, and no longer. */
const SHIFT_MS = 300;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribe, read, () => "light" as Theme);
  const shifting = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(shifting.current), []);

  /** One attribute; everything crossfades for the length of `data-shift`. */
  const toggle = useCallback(() => {
    const root = document.documentElement;
    const next: Theme = read() === "dark" ? "light" : "dark";

    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      root.setAttribute("data-shift", "");
      window.clearTimeout(shifting.current);
      shifting.current = window.setTimeout(
        () => root.removeAttribute("data-shift"),
        SHIFT_MS,
      );
    }

    root.setAttribute("data-theme", next);
    try {
      localStorage.setItem("aoj-theme", next);
    } catch {}
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return <ThemeCtx.Provider value={{ theme, toggle }}>{children}</ThemeCtx.Provider>;
}
