"use client";

import { useState, type CSSProperties } from "react";
import type { Tally } from "@/lib/content";

/** This reader's vote: up, down, or none. Never sent anywhere. */
export type Vote = 0 | 1 | -1;

/** A vote, held by the row or comment that shows it. */
export function useVote() {
  const [vote, setVote] = useState<Vote>(0);
  /** casting the same way twice takes the vote back */
  const cast = (v: 1 | -1) => setVote((cur) => (cur === v ? 0 : v));
  return { vote, cast };
}

/** The shipped tally with this reader's vote counted in. */
const counted = (t: Tally, vote: Vote): Tally => ({
  up: t.up + (vote === 1 ? 1 : 0),
  down: t.down + (vote === -1 ? 1 : 0),
});

function Chevron({ up }: { up: boolean }) {
  return (
    <svg viewBox="0 0 14 14" aria-hidden>
      <path
        d={up ? "M3 8.5 L7 4.5 L11 8.5" : "M3 5.5 L7 9.5 L11 5.5"}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Up and down, each with its own count. Both numbers are printed because a
 * score of 20 means something different at 24 to 4 than at 400 to 380.
 */
export function Votes({
  tally,
  vote,
  onVote,
  size,
  stacked,
}: {
  tally: Tally;
  vote: Vote;
  onVote: (v: 1 | -1) => void;
  /** `sm` sits in a line of comment actions */
  size?: "sm";
  /** up over down, for a narrow column such as a row's lead cell */
  stacked?: boolean;
}) {
  const t = counted(tally, vote);
  const up = t.up.toLocaleString("en-GB");
  const down = t.down.toLocaleString("en-GB");
  /* stacked, both counts take the wider one's width, so the arrows line up and
     the pair centres as one block rather than each line on its own */
  const digits = stacked
    ? ({ "--digits": Math.max(up.length, down.length) } as CSSProperties)
    : undefined;

  return (
    <span className="votes" data-size={size} data-stacked={stacked || undefined} style={digits}>
      {([1, -1] as const).map((dir) => {
        const on = vote === dir;
        const n = dir === 1 ? up : down;
        return (
          <button
            key={dir}
            className="votes__btn"
            type="button"
            data-dir={dir === 1 ? "up" : "down"}
            data-on={on}
            aria-pressed={on}
            aria-label={`${dir === 1 ? "Upvote" : "Downvote"} · ${n}`}
            onClick={() => onVote(dir)}
          >
            <Chevron up={dir === 1} />
            <span className="votes__n mono" data-v={on || undefined}>
              {n}
            </span>
          </button>
        );
      })}
    </span>
  );
}
