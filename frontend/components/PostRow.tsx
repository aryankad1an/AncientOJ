"use client";

import { useEffect, useMemo, useState } from "react";
import { useRefresh } from "@/lib/refresh";
import {
  BarButton,
  BarLink,
  ConfirmButton,
  Disclosure,
  FeedEmpty,
  FeedRowExpandable,
  FeedRowPanel,
  Loading,
  PostBody,
  UserLink,
  Votes,
  When,
  toast,
  useVote,
} from "./ui";
import { api, postPath } from "@/lib/api";
import { entryNo, entrySlug, type Comment, type Post, type PostHead } from "@/lib/content";
import { excerpt, parseMarkdown } from "@/lib/markdown";
import { useHold } from "@/lib/hold";
import { useMe, useSend } from "@/lib/session";

/** The anchor an entry's row carries, so `?read=` can bring it into view. */
export const entryAnchor = (slug: string) => `entry-${slug}`;

/** How long an opening row waits for its entry before it opens on the spinner instead. */
const PATIENCE = 200;

type Got = { as: string | null; post: Post | null; thread: Comment[] | null };

/**
 * The whole of an entry the list may only have the head of, and its thread,
 * which opens with it. Asked for the first time it is wanted, and again if the
 * list says it has been edited since.
 */
function useWhole(post: Post | PostHead, wanted: boolean) {
  const [got, setGot] = useState<Got | null>(null);
  const mine = got && got.as === post.edited ? got : null;
  const whole = "body" in post ? post : (mine?.post ?? null);
  const ask = wanted && !whole && !mine;
  const { code, edited } = post;
  const both = post.comments > 0;

  useEffect(() => {
    if (!ask) return;
    let left = false;
    const settle = (found: Post | null, thread: Comment[] | null) =>
      !left && setGot({ as: edited, post: found, thread });
    // together, so the row opens once, to its full height. The thread is not
    // worth failing over: without it, the comments ask again for themselves
    Promise.all([api.post(code), both ? api.thread(code).catch(() => null) : null]).then(
      ([found, thread]) => settle(found, thread),
      () => settle(null, null),
    );
    return () => {
      left = true;
    };
  }, [ask, code, edited, both]);

  return {
    whole,
    thread: mine?.thread,
    failed: !whole && mine !== null,
    retry: () => setGot(null),
  };
}

/**
 * Whether an open row has unfolded yet. It waits for what it opens onto to be
 * there and laid out: content landing part-way through moves the rest of the
 * way in one frame.
 */
function useUnfolded(open: boolean, ready: boolean) {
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
  thread: given,
  open: opened,
  onToggle,
  pins = false,
}: {
  post: Post | PostHead;
  collapsible?: boolean;
  /** its comments, when the page brought them */
  thread?: Comment[] | null;
  open?: boolean;
  onToggle?: () => void;
  /** says so when it is pinned: the home page, where pins are what lead it */
  pins?: boolean;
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

  const { whole, thread: fetched, failed, retry } = useWhole(post, seen);
  const thread = given ?? fetched;
  const unfolded = useUnfolded(open, seen && (whole !== null || failed));
  const text = whole?.body;
  const blocks = useMemo(() => (text === undefined ? [] : parseMarkdown(text)), [text]);

  const cells = {
    className: "row--post",
    // the id, and the vote straight under it where a reader's eye starts the row
    lead: (
      <>
        <span>{entryNo(post.code)}</span>
        <Votes tally={tally} onVote={cast} own={own} stacked />
      </>
    ),
    title: post.title,
  };

  const byline = (
    <>
      {/* who and when; the comment count heads the thread itself */}
      <UserLink handle={post.author} /> — <When iso={post.date} />
      {post.edited && " · edited"}
      {pins && place.pinned && <span className="row__pin"> · pinned</span>}
    </>
  );

  const body = whole ? (
    <PostBody
      post={whole}
      blocks={blocks}
      thread={thread}
      actions={
        (own || me?.operator) && (
          <>
            {own && <OwnActions code={post.code} />}
            {me?.operator && (
              <PlaceActions
                code={post.code}
                place={place}
                listed={`${post.featured}:${post.pinned}`}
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
          {byline} — {open ? "click to close" : "click to read"}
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

/** What an operator can do with an entry: put it on the home page, pin it there, or neither. */
function PlaceActions({
  code,
  place,
  listed,
  onPlaced,
}: {
  code: string;
  place: Placement;
  /** where the list it is in has it: when that catches up, the list may have moved it */
  listed: string;
  onPlaced: (p: Placement) => void;
}) {
  const refresh = useRefresh();
  const { busy, error, send } = useSend();
  // pinned, it goes to the top; unpinned, back down the list. The page follows it,
  // so the entry and the button just pressed stay under the pointer
  const { ref, hold, release } = useHold<HTMLSpanElement>(listed);
  const go = (home: boolean, pinned: boolean, said: string) =>
    send(async () => {
      try {
        const { featured, pinned: now } = await api.placePost(code, { home, pinned });
        hold();
        onPlaced({ featured, pinned: now });
        toast(said);
        // the home page is fetched again, in its new order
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
          <BarButton
            disabled={busy}
            onClick={() =>
              place.pinned
                ? go(true, false, "Unpinned")
                : go(true, true, "Pinned to the home page")
            }
          >
            {place.pinned ? "unpin" : "pin to home"}
          </BarButton>
          <BarButton disabled={busy} onClick={() => go(false, false, "Taken off the home page")}>
            take off home
          </BarButton>
        </>
      ) : (
        <BarButton disabled={busy} onClick={() => go(true, false, "Put on the home page")}>
          put on home
        </BarButton>
      )}
      {error && <span className="mono dim plain">{error}</span>}
    </>
  );
}

/** What its author can do with an entry. */
function OwnActions({ code }: { code: string }) {
  const refresh = useRefresh();
  const { busy, error, send } = useSend();

  return (
    <>
      <BarLink href={`/blog/${entrySlug(code)}/edit`}>edit</BarLink>
      <ConfirmButton
        disabled={busy}
        question="Delete this entry?"
        detail="Its comments go with it. This cannot be undone."
        confirm="delete"
        onConfirm={() =>
          send(async () => {
            await api.deletePost(code);
            toast("Entry deleted");
            // whichever list this is in is fetched again without it
            refresh();
          })
        }
      >
        delete
      </ConfirmButton>
      {error && <span className="mono dim plain">{error}</span>}
    </>
  );
}
