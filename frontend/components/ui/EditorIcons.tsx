import type { ReactNode } from "react";
import type { ToolDef } from "@/lib/mdedit";

/**
 * The editor's tool marks: one 16px grid, one 1.5 stroke, round ends, drawn in
 * `currentColor`, so they sit with the mono type around them and take its ink.
 */
const PATHS: Record<ToolDef["tool"], ReactNode> = {
  bold: <path d="M5 3.5h3.75a2.25 2.25 0 0 1 0 4.5H5zM5 8h4.25a2.25 2.25 0 0 1 0 4.5H5z" />,
  italic: <path d="M7.5 3.5h4.5M4 12.5h4.5M10 3.5l-4 9" />,
  code: <path d="M5.5 5 2.5 8l3 3M10.5 5l3 3-3 3" />,
  link: (
    <path d="M6.75 9.25a2.5 2.5 0 0 0 3.54 0l2.12-2.12a2.5 2.5 0 0 0-3.54-3.54l-.7.7M9.25 6.75a2.5 2.5 0 0 0-3.54 0L3.59 8.87a2.5 2.5 0 0 0 3.54 3.54l.7-.7" />
  ),
  heading: <path d="M2.75 3.5v9M8.75 3.5v9M2.75 8h6M11 9.25a1.4 1.4 0 1 1 2.4 1l-2.4 2.25h2.75" />,
  quote: <path d="M3 3.5v9M6.25 5.25h7M6.25 8h7M6.25 10.75h4.5" />,
  bullets: (
    <>
      <path d="M6.5 4.5h7M6.5 8h7M6.5 11.5h7" />
      <circle cx="3" cy="4.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="3" cy="8" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="3" cy="11.5" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  numbers: <path d="M7 4.5h6.5M7 8h6.5M7 11.5h6.5M2.5 3.25h1v3M2.5 6.25h2M2.4 9.6a.9.9 0 1 1 1.5.7L2.4 11.75h1.8" />,
  block: (
    <path d="M6 3.5c-1.25 0-1.5.75-1.5 2v.75C4.5 7.4 4 8 3 8c1 0 1.5.6 1.5 1.75v.75c0 1.25.25 2 1.5 2M10 3.5c1.25 0 1.5.75 1.5 2v.75C11.5 7.4 12 8 13 8c-1 0-1.5.6-1.5 1.75v.75c0 1.25-.25 2-1.5 2" />
  ),
  maths: <path d="M12 4V3.5H4l4.25 4.5L4 12.5h8V12" />,
  // the same sigma, standing between the rules that set a block apart
  mathblock: <path d="M2.5 2.5h11M2.5 13.5h11M10.5 5.5v-.25h-5l2.75 2.75-2.75 2.75h5v-.25" />,
  picture: (
    <>
      <path d="M2.5 3.5h11v9h-11zM2.5 10.75l3-3 2.75 2.75 1.75-1.75 3.5 3.25" />
      <circle cx="10.5" cy="6.25" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
  mention: (
    <path d="M10.25 8a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0zm0 0v.9a1.6 1.6 0 0 0 3.2 0V8a5.45 5.45 0 1 0-2.2 4.37" />
  ),
};

export function ToolIcon({ tool }: { tool: ToolDef["tool"] }) {
  return (
    <svg
      className="mde__ico"
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {PATHS[tool]}
    </svg>
  );
}
