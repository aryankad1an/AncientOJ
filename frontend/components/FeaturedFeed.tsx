"use client";

import { useRef, useState } from "react";
import { PostRow, type Placement } from "./PostRow";
import { Feed, FeedEmpty, Pagination } from "./ui";
import type { Post, PostPage } from "@/lib/content";
import { useUrlState } from "@/lib/urlstate";

type Moved = Placement & { at: number };

// one empty list, not a new one each time, so it reads as unchanged
const NO_PINS: Post[] = [];

/**
 * Where an operator has just put entries, less what the lists fetched since
 * say too. What a list no longer holds is no business of this page's.
 */
function stillAhead(moved: Record<string, Moved>, items: Post[], pinned: Post[]) {
  return Object.fromEntries(
    Object.entries(moved).filter(([code, m]) => {
      const listed = items.find((p) => p.code === code) ?? pinned.find((p) => p.code === code);
      return listed !== undefined && (listed.featured !== m.featured || listed.pinned !== m.pinned);
    }),
  );
}

/**
 * The home page: what is pinned heads it, the latest pin first, and then the
 * featured entries in full, a page at a time. A pinned entry is in both: at
 * the top, and where it always was, marked. Pinning one puts it at the top at
 * once, before the lists come again, and leaves it where it is.
 */
export function FeaturedFeed({ posts, pinned = NO_PINS }: { posts: PostPage; pinned?: Post[] }) {
  const { set } = useUrlState();
  const [moved, setMoved] = useState<Record<string, Moved>>({});
  const order = useRef(0);

  const [lists, setLists] = useState({ posts, pinned });
  if (lists.posts !== posts || lists.pinned !== pinned) {
    setLists({ posts, pinned });
    setMoved((m) => stillAhead(m, posts.items, pinned));
  }

  const placeOf = (p: Post): Placement => moved[p.code] ?? p;
  const onPlaced = (code: string) => (p: Placement) =>
    setMoved((m) => ({ ...m, [code]: { ...p, at: ++order.current } }));

  // the pins head the first page only: the rest are pages of the list itself
  const first = posts.page === 1;
  const justPinned = Object.entries(moved)
    .filter(([code, m]) => m.pinned && !pinned.some((p) => p.code === code))
    .sort(([, a], [, b]) => b.at - a.at)
    .flatMap(([code]) => posts.items.filter((p) => p.code === code));
  const top = first ? [...justPinned, ...pinned.filter((p) => placeOf(p).pinned)] : [];

  const row = (p: Post, copy?: string) => (
    <PostRow
      key={copy ? `${copy}:${p.code}` : p.code}
      post={p}
      collapsible={false}
      pins
      place={placeOf(p)}
      onPlaced={onPlaced(p.code)}
      copy={copy}
    />
  );

  return (
    <>
      <Feed>
        {top.map((p) => row(p, "pinned"))}
        {posts.items.map((p) => row(p))}
        {posts.total === 0 && <FeedEmpty>Nothing is featured yet.</FeedEmpty>}
      </Feed>
      <Pagination
        page={posts.page}
        pages={posts.pages}
        onPage={(p) => set({ page: p === 1 ? null : String(p) })}
      />
    </>
  );
}
