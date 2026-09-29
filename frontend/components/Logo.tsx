import type { CSSProperties } from "react";

/** The mark: a binary tree filling a delta — an algorithm structure and the "A" at once. */
function LogoMark() {
  return (
    <svg className="wm__mark" viewBox="0 0 100 100" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="6" strokeLinecap="square">
        <line x1="50" y1="14" x2="24" y2="54" />
        <line x1="50" y1="14" x2="76" y2="54" />
        <line x1="24" y1="54" x2="8" y2="90" />
        <line x1="24" y1="54" x2="40" y2="90" />
        <line x1="76" y1="54" x2="60" y2="90" />
        <line x1="76" y1="54" x2="92" y2="90" />
      </g>
      {/* source order is the reading order of the tree: root, branches, leaves */}
      <g fill="currentColor">
        <circle className="logo__n" cx="50" cy="14" r="11" />
        <circle className="logo__n" cx="24" cy="54" r="9" />
        <circle className="logo__n" cx="76" cy="54" r="9" />
        <circle className="logo__n" cx="8" cy="90" r="8" />
        <circle className="logo__n" cx="40" cy="90" r="8" />
        <circle className="logo__n" cx="60" cy="90" r="8" />
        <circle className="logo__n" cx="92" cy="90" r="8" />
      </g>
    </svg>
  );
}

export function Wordmark({ size = 20 }: { size?: number }) {
  return (
    <span className="wm" style={{ "--wm": `${size}px` } as CSSProperties}>
      <LogoMark />
      <span>
        ncient<span className="acc wm__oj">oj</span>
      </span>
    </span>
  );
}
