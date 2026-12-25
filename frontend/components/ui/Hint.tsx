"use client";

import { useId, type ReactNode } from "react";

/**
 * A line that shows while its control is pointed at or has the focus: why it
 * cannot be used, say. The browser's own title waits a second and never shows
 * for a keyboard. A disabled control takes no focus, so `still` lets the hint
 * take it instead.
 */
export function Hint({ text, still = false, children }: {
  text: string;
  still?: boolean;
  /** the control, given the id that describes it */
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <span className="hint" tabIndex={still ? 0 : undefined} aria-describedby={still ? id : undefined}>
      {children(id)}
      <span className="hint__tip mono plain" role="tooltip" id={id}>
        {text}
      </span>
    </span>
  );
}
