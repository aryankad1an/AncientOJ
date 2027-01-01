"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { api, statusOf } from "@/lib/api";
import type { Tally, Vote } from "@/lib/content";
import { sessionId, useGate, useMe } from "@/lib/session";
import { spot } from "./Spot";
import { tip } from "./Tip";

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

/** How long presses have to pause before the last vote is sent. */
const SEND_AFTER = 300;

type VoteWork = {
  identity: string;
  key: string;
  given: string;
  said: string;
  path: string;
  session: number;
  held: Tally;
  wanted: Vote;
  busy: boolean;
  timer?: ReturnType<typeof setTimeout>;
};

const pending = (work: VoteWork) => work.busy || work.wanted !== work.held.vote;

/**
 * A vote on one entry or comment, at `path`. It shows at once, waits a moment
 * in case another press follows, and goes back if the API refuses it.
 */
export function useVote(item: Tally, path: string) {
  const { gate, signIn } = useGate();
  const key = `${useMe()?.username ?? ""} ${path}`;
  const session = sessionId();
  const identity = `${session} ${key}`;
  const said = saying(item);
  const given = `${identity} ${said}`;
  const held0 = standing(key, item);
  const newWork = (): VoteWork => ({
    identity, key, given, said, path, session, held: held0, wanted: held0.vote, busy: false,
  });
  const current = useRef(newWork());
  const send = useRef<(work: VoteWork) => void>(() => {});
  const [state, setState] = useState({ identity, given, held: held0, vote: held0.vote, pending: false });

  // A refresh supplies a new baseline, not a new intention. Only changing the
  // reader or the item discards a pending vote.
  if (state.given !== given) {
    const keep = state.identity === identity && state.pending;
    setState({ identity, given, held: held0, vote: keep ? state.vote : held0.vote, pending: keep });
  }

  const publish = (work: VoteWork) => {
    if (current.current !== work || sessionId() !== work.session) return;
    const next = { identity: work.identity, given: work.given, held: work.held, vote: work.wanted, pending: pending(work) };
    setState((s) => s.given === next.given ? next : s);
  };

  useLayoutEffect(() => {
    const work = current.current;
    if (work.identity !== identity) {
      clearTimeout(work.timer);
      current.current = newWork();
    } else if (work.given !== given) {
      const keep = pending(work);
      work.given = given;
      work.said = said;
      work.held = held0;
      if (!keep) work.wanted = held0.vote;
    }

    send.current = (work) => {
      clearTimeout(work.timer);
      work.timer = undefined;
      // Never send a previous reader's deferred work with a new session.
      if (current.current !== work || sessionId() !== work.session || work.busy) return;
      const vote = work.wanted;
      // a burst that ends where the API already is needs nothing sent
      if (vote === work.held.vote) return publish(work);
      const sentFrom = work.said;
      work.busy = true;
      void (async () => {
        try {
          const held = await api.vote(work.path, vote);
          // Even a superseded answer is the last confirmed tally. Rebase the
          // optimistic vote on it, and use it if the next request fails.
          work.held = held;
          remember(work.key, sentFrom, held);
          if (work.said !== sentFrom) remember(work.key, work.said, held);
          if (work.wanted === vote) work.wanted = held.vote;
        } catch (e) {
          if (work.wanted === vote) work.wanted = work.held.vote;
          if (statusOf(e) === 401 && current.current === work && sessionId() === work.session) signIn();
        } finally {
          work.busy = false;
          publish(work);
          // Wait for any remaining debounce, or send the latest vote if its
          // timer already elapsed while this request was in flight.
          if (work.timer === undefined && pending(work)) send.current(work);
        }
      })();
    };
  });

  // a pause not yet over when the page goes still still sends the last vote
  useEffect(() => () => {
    send.current(current.current);
  }, []);

  /** casting the same way twice takes the vote back */
  const cast = (dir: 1 | -1) => {
    if (!gate()) return;
    const work = current.current;
    work.wanted = work.wanted === dir ? 0 : dir;
    publish(work);
    // another press during the pause starts it again, so only the last vote goes
    clearTimeout(work.timer);
    work.timer = setTimeout(() => send.current(work), SEND_AFTER);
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
            {...spot(on && "voted")}
            aria-pressed={on}
            aria-label={own
              ? `${dir === 1 ? "Upvote" : "Downvote"} · ${n} · you cannot upvote or downvote your own writing`
              : `${dir === 1 ? "Upvote" : "Downvote"} · ${n}`}
            disabled={own}
            {...tip(own && "You cannot upvote or downvote your own writing.")}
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
