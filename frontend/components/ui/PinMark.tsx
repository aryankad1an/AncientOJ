import { tip } from "./Tip";

/**
 * Says an entry is pinned: a pin, drawn on the editor icons' 16px grid with
 * their 1.5 stroke in `currentColor`, and the word for anybody who cannot see it.
 */
export function PinMark() {
  return (
    <span className="pinmark" {...tip("pinned to the home page")}>
      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9.75 2.5 13.5 6.25M10.9 3.65 7.6 7l-2.85.5 3.75 3.75.5-2.85 3.35-3.3M6.6 9.4 2.75 13.25" />
      </svg>
      <span className="pinmark__word">pinned</span>
    </span>
  );
}
