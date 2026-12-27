"use client";

import { useEffect, useMemo, useState } from "react";
import { useRefresh, wholePage } from "@/lib/refresh";
import { useHold } from "@/lib/hold";
import {
  BarButton,
  BarLink,
  ConfirmButton,
  Disclosure,
  PinMark,
  FeedEmpty,
  FeedRowExpandable,
  FeedRowPanel,
  Loading,
  PostBody,
  Spot,
  UserLink,
  Votes,
  When,
  spot,
  toast,
  toastAfterReload,
  useVote,
} from "./ui";
import { api, postPath } from "@/lib/api";
import { entryNo, entrySlug, type Post, type PostHead } from "@/lib/content";
import { excerpt, parseMarkdown } from "@/lib/markdown";
import { useMe, useSend } from "@/lib/session";

/** The anchor an entry's row carries, so `?read=` can bring it into view. */
export const entryAnchor = (slug: string) => `entry-${slug}`;

/** How long an opening row waits for its entry before it opens on the spinner instead. */
const PATIENCE = 200;

type Got = { as: string | null; post: Post | null };

/**
 * The whole of an entry the list may only have the head of. Asked for the first
 * time it is wanted, and again if the list says it has been edited since. Its
 * comments are not: they are fetched by themselves, once they are opened.
 */
function useWhole(post: Post | PostHead, wanted: boolean) {
  const [got, setGot] = useState<Got | null>(null);
  const mine = got && got.as === post.edited ? got : null;
  const whole = "body" in post ? post : (mine?.post ?? null);
  const ask = wanted && !whole && !mine;
  const { code, edited } = post;

  useEffect(() => {
    if (!ask) return;
    let left = false;
    const settle = (found: Post | null) => !left && setGot({ as: edited, post: found });
    api.post(code).then(settle, () => settle(null));
    return () => {
      left = true;
    };
  }, [ask, code, edited]);

  return {
    whole,
    failed: !whole && mine !== null,
    retry: () => setGot(null),
  };
}

/**
 * Whether an open row has unfolded yet. It waits for what it opens onto to be
 * there and laid out: content landing part-way through moves the rest of the
 * way in one frame.
 */
export function useUnfolded(open: boolean, ready: boolean) {
  const [done, setDone] = useState(open && ready);

  useEffect(() => {
    if (!open || done) return;
    if (ready) {
      const frame = requestAnimationFrame(() => setDone(true));
      return () => cancelAnimationFrame(frame);
    }
    const timer = setTimeout(() => setDone(true), PATIENCE);
    return () => clearTimeout(timer);
  }, [open, ready, done]);

  return open && done;
}

/**
 * A blog entry in a list. Collapsible shows the excerpt and opens in place.
 * A list that keeps open entries in the address passes `open` and `onToggle`;
 * anywhere else the row remembers for itself.
 */
export function PostRow({
  post,
  collapsible = true,
  open: opened,
  onToggle,
  pins = false,
  relist,
}: {
  post: Post | PostHead;
  collapsible?: boolean;
  open?: boolean;
  onToggle?: () => void;
  /** says so when it is pinned: the home page, where pins lead */
  pins?: boolean;
  /** fetches the list it is in again, when the list keeps its own; otherwise the page is */
  relist?: Relist;
}) {
  const [mine, setMine] = useState(false);
  const open = opened ?? mine;
  const toggle = onToggle ?? (() => setMine((o) => !o));
  const { tally, cast } = useVote(post, postPath(post.code));
  const me = useMe();
  const own = me?.username === post.author;
  // where an operator last put it, until the list catches up
  const [placed, setPlaced] = useState<Placement | null>(null);
  const place = placed ?? post;
  const shown = !collapsible || open;
  // once opened it stays, so a draft under it survives the fold
  const [seen, setSeen] = useState(shown);
  if (shown && !seen) setSeen(true);

  const { whole, failed, retry } = useWhole(post, seen);
  const unfolded = useUnfolded(open, seen && (whole !== null || failed));
  const text = whole?.body;
  const blocks = useMemo(() => (text === undefined ? [] : parseMarkdown(text)), [text]);
  // deleted: gone at once, not when the list fetched again without it arrives
  const [gone, setGone] = useState(false);
  if (gone) return null;

  const cells = {
    className: "row--post",
    // the id, and the vote straight under it where a reader's eye starts the row
    lead: (
      <>
        <span>{entryNo(post.code)}</span>
        <Spot name={!own && "votes"}><Votes tally={tally} onVote={cast} own={own} stacked /></Spot>
      </>
    ),
    title: post.title,
  };

  const byline = (
    <>
      {/* who and when; the comment count heads the thread itself */}
      <UserLink handle={post.author} /> — <When iso={post.date} />
      {post.edited && " · edited"}
      {pins && place.pinned && <PinMark />}
    </>
  );

  const body = whole ? (
    <PostBody
      post={whole}
      blocks={blocks}
      actions={
        (own || me?.operator) && (
          <>
            {own && <OwnActions code={post.code} onDeleted={() => setGone(true)} relist={relist} />}
            {me?.operator && (
              <PlaceActions
                code={post.code}
                place={place}
                listed={`${post.featured}:${post.pinned}`}
                reloads={pins}
                onPlaced={setPlaced}
              />
            )}
          </>
        )
      }
    />
  ) : failed ? (
    <FeedEmpty action={<BarButton onClick={retry}>try again</BarButton>}>
      The entry could not be fetched.
    </FeedEmpty>
  ) : (
    <Loading label="Opening" />
  );

  if (!collapsible) {
    return (
      <FeedRowPanel {...cells} sub={byline}>
        {body}
      </FeedRowPanel>
    );
  }

  return (
    <FeedRowExpandable
      {...cells}
      id={entryAnchor(entrySlug(post.code))}
      open={open}
      onToggle={toggle}
      sub={
        <>
          {byline} — <span {...spot(!!onToggle && "entry")}>{open ? "click to close" : "click to read"}</span>
        </>
      }
      body={
        <Disclosure open={!unfolded}>
          <span>{"excerpt" in post ? post.excerpt : excerpt(blocks)}</span>
        </Disclosure>
      }
    >
      <Disclosure open={unfolded}>{seen && body}</Disclosure>
    </FeedRowExpandable>
  );
}

type Placement = Pick<Post, "featured" | "pinned">;

/** Fetches the list it is in again, where the list keeps its own. */
export type Relist = () => Promise<void>;

/**
 * What an operator can do with an entry: put it on the home page, pin it there,
 * or neither. On the home page each loads the whole page again, from its top,
 * as the list is now in a new order; anywhere else the list stays as it is,
 * and the entry and the button just pressed stay under the pointer.
 */
function PlaceActions({
  code,
  place,
  listed,
  reloads = false,
  onPlaced,
}: {
  code: string;
  place: Placement;
  /** where the list it is in has it: when that catches up, the page may have moved */
  listed: string;
  /** the list it is in is ordered by where operators put things: the home page */
  reloads?: boolean;
  onPlaced: (p: Placement) => void;
}) {
  const refresh = useRefresh();
  const { busy, error, send } = useSend();
  const { ref, hold, release } = useHold<HTMLSpanElement>(listed);
  // off from the press until the page is gone
  const [leaving, setLeaving] = useState(false);
  const off = (busy || leaving) && "wait for the last change to be saved";
  const go = (home: boolean, pinned: boolean, said: string) =>
    send(async () => {
      if (reloads) {
        await api.placePost(code, { home, pinned });
        setLeaving(true);
        toastAfterReload(said);
        wholePage.reloadFromTop();
        return;
      }
      try {
        const placed = await api.placePost(code, { home, pinned });
        hold();
        onPlaced({ featured: placed.featured, pinned: placed.pinned });
        toast(said);
        refresh();
      } catch (e) {
        release();
        throw e;
      }
    });

  return (
    <>
      <span ref={ref} hidden />
      {place.featured ? (
        <>
          <Spot name="staff-pin">
            <BarButton
              disabled={off}
              onClick={() =>
                place.pinned
                  ? go(true, false, "Unpinned")
                  : go(true, true, "Pinned to the home page")
              }
            >
              {place.pinned ? "unpin" : "pin to home"}
            </BarButton>
          </Spot>
          <BarButton disabled={off} onClick={() => go(false, false, "Taken off the home page")}>
            take off home
          </BarButton>
        </>
      ) : (
        <BarButton disabled={off} onClick={() => go(true, false, "Put on the home page")}>
          put on home
        </BarButton>
      )}
      {error && <span className="mono dim plain">{error}</span>}
    </>
  );
}

/** What its author can do with an entry. */
function OwnActions({
  code,
  onDeleted,
  relist,
}: {
  code: string;
  onDeleted: () => void;
  relist?: Relist;
}) {
  const refresh = useRefresh();
  const { busy, error, send } = useSend();

  return (
    <>
      <BarLink href={`/blog/${entrySlug(code)}/edit`}>edit</BarLink>
      <ConfirmButton
        disabled={busy && "it is being deleted"}
        question="Delete this entry?"
        detail="Its comments go with it. This cannot be undone."
        confirm="delete"
        onConfirm={() =>
          send(async () => {
            await api.deletePost(code);
            onDeleted();
            toast("Entry deleted");
            // whichever list this is in is fetched again without it
            if (relist) await relist();
            else refresh();
          })
        }
      >
        delete
      </ConfirmButton>
      {error && <span className="mono dim plain">{error}</span>}
    </>
  );
}
