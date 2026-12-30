"use client";

import { useLinkStatus } from "next/link";

/**
 * The signal of `Loading`, running round the frame of the control it is in:
 * what was pressed is under way. The control says so in words, to a screen
 * reader too. It takes no room, so nothing moves for it.
 */
export function Lap({ late = false }: {
  /** waits a moment first, for what most often comes at once */
  late?: boolean;
}) {
  return (
    <svg className="lap" data-late={late || undefined} aria-hidden focusable="false">
      <rect width="100%" height="100%" pathLength={100} />
    </svg>
  );
}

/** The same inside a link, while the page it leads to is on its way. */
export const LinkLap = () => (useLinkStatus().pending ? <Lap late /> : null);
