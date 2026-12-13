"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { ApiError, api } from "@/lib/api";
import type { Tally, Vote } from "@/lib/content";
import { useGate, useMe } from "@/lib/session";

/**
 * What the API last answered, by reader and path, for going back to a page the
 * router kept: that page still says what it said before the vote. `outdated`
 * is every such saying, so a page that says anything else is believed.
 */
const answered = new Map<string, { held: Tally; outdated: Set<string> }>();

const saying = (t: Tally) => `${t.up} ${t.down} ${t.vote}`;

/** What to show for a page that says `item`. */
function standing(key: string, item: Tally): Tally {
  const last = answered.get(key);
  return last?.outdated.has(saying(item)) ? last.held : item;
}

/** The API answered `held` to a vote cast on a page that says `said`. */
function remember(key: string, said: string, held: Tally) {
  const outdated = answered.get(key)?.outdated ?? new Set();
  outdated.add(said);
  // a vote taken back says what it said before, and that is the truth again
  outdated.delete(saying(held));
  answered.set(key, { held, outdated });
}

type Standing = { given: string; held: Tally; vote: Vote };

/**
 * Everything showing one reader's vote on one item: a page may show an entry
 * twice, pinned at the top and in its place, and both say the same. Their
 * votes go out one at a time, in the order pressed, whichever was pressed.
 */
const shared = new Map<string, { line: Promise<void>; latest: number; peers: Set<(f: (s: Standing) => Standing) => void> }>();

function sharedBy(key: string) {
  let one = shared.get(key);
  if (!one) shared.set(key, (one = { line: Promise.resolve(), latest: 0, peers: new Set() }));
  return one;
}

/**
 * A vote on one entry or comment, at `path`. It shows at once and goes back
 * if the API refuses it.
 */
export function useVote(item: Tally, path: string) {
  const { gate, signIn } = useGate();
  const key = `${useMe()?.username ?? ""} ${path}`;
  const said = saying(item);
  const given = `${key} ${said}`;
  const held0 = standing(key, item);
  /** `held` is what the API last said; `vote` is what was last pressed */
  const [state, setState] = useState<Standing>({ given, held: held0, vote: held0.vote });
  const all = sharedBy(key);

  useEffect(() => {
    const peers = sharedBy(key).peers;
    peers.add(setState);
    return () => {
      peers.delete(setState);
    };
  }, [key]);

  const tell = (f: (s: Standing) => Standing) => {
    if (all.peers.size === 0) setState(f);
    else all.peers.forEach((p) => p(f));
  };

  // the page fetched the item again, so what it says now is what stands
  if (state.given !== given) setState({ given, held: held0, vote: held0.vote });

  /** casting the same way twice takes the vote back */
  const cast = (dir: 1 | -1) => {
    if (!gate()) return;
    const vote: Vote = state.vote === dir ? 0 : dir;
    tell((s) => ({ ...s, vote }));

    // one request at a time, in the order they were pressed, skipping any already pressed past
    const n = ++all.latest;
    all.line = all.line.then(async () => {
      if (n !== all.latest) return;
      try {
        const held = await api.vote(path, vote);
        remember(key, said, held);
        tell((s) => ({ ...s, held, vote: n === all.latest ? held.vote : s.vote }));
      } catch (e) {
        if (n !== all.latest) return;
        tell((s) => ({ ...s, vote: s.held.vote }));
        if (e instanceof ApiError && e.status === 401) signIn();
      }
    });
  };

  const { held, vote } = state;
  const tally: Tally = {
    up: held.up + Number(vote === 1) - Number(held.vote === 1),
    down: held.down + Number(vote === -1) - Number(held.vote === -1),
    vote,
  };
  return { tally, cast };
}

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
  onVote,
  own = false,
  size,
  stacked,
}: {
  tally: Tally;
  onVote: (v: 1 | -1) => void;
  /** the reader wrote it, so the counts are only to look at */
  own?: boolean;
  /** `sm` sits in a line of comment actions */
  size?: "sm";
  /** up over down, for a narrow column such as a row's lead cell */
  stacked?: boolean;
}) {
  const up = tally.up.toLocaleString("en-GB");
  const down = tally.down.toLocaleString("en-GB");
  /* stacked, both counts take the wider one's width, so the arrows line up and
     the pair centres as one block rather than each line on its own */
  const digits = stacked
    ? ({ "--digits": Math.max(up.length, down.length) } as CSSProperties)
    : undefined;

  return (
    <span className="votes" data-size={size} data-stacked={stacked || undefined} style={digits}>
      {([1, -1] as const).map((dir) => {
        const on = tally.vote === dir;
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
            disabled={own}
            title={own ? "your own" : undefined}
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
