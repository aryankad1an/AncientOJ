"use client";

import { useTheme } from "./ThemeProvider";
import { tip } from "./ui/Tip";

/** One icon, two states. Sun and moon share a square and rotate past each other. */
export function ThemeToggle() {
  const { theme, toggle } = useTheme();

  return (
    <button
      className="tglr"
      type="button"
      role="switch"
      aria-checked={theme === "dark"}
      aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      {...tip(theme === "dark" ? "Light" : "Dark", true)}
      onClick={() => toggle()}
    >
      <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden>
        <g className="tglr__sun">
          <circle cx="12" cy="12" r="4.6" fill="currentColor" />
          <g stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            <line x1="12" y1="1.8" x2="12" y2="3.8" />
            <line x1="12" y1="20.2" x2="12" y2="22.2" />
            <line x1="1.8" y1="12" x2="3.8" y2="12" />
            <line x1="20.2" y1="12" x2="22.2" y2="12" />
            <line x1="4.8" y1="4.8" x2="6.2" y2="6.2" />
            <line x1="17.8" y1="17.8" x2="19.2" y2="19.2" />
            <line x1="4.8" y1="19.2" x2="6.2" y2="17.8" />
            <line x1="17.8" y1="6.2" x2="19.2" y2="4.8" />
          </g>
        </g>

        <path
          className="tglr__moon"
          d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"
          fill="currentColor"
        />
      </svg>
    </button>
  );
}
