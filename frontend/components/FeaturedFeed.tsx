"use client";

import { PostRow } from "./PostRow";
import { Feed, FeedEmpty, Pagination } from "./ui";
import type { Comment, PostPage } from "@/lib/content";
import { useUrlState } from "@/lib/urlstate";

/** The home feed: featured entries in full with their comments, a page at a time, what is pinned first. */
export function FeaturedFeed({
  posts,
  threads = {},
}: {
  posts: PostPage;
  /** each entry's comments by its code, fetched with the page */
  threads?: Record<string, Comment[] | null>;
}) {
  const { set } = useUrlState();

  return (
    <>
      <Feed>
        {posts.items.map((p) => (
          <PostRow key={p.code} post={p} thread={threads[p.code]} collapsible={false} pins />
        ))}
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
