"use client";

import { PostRow } from "./PostRow";
import { Feed, FeedEmpty, Pagination } from "./ui";
import type { PostPage } from "@/lib/content";
import { useUrlState } from "@/lib/urlstate";

/** The home feed: featured entries in full, a page at a time, what is pinned first. */
export function FeaturedFeed({ posts }: { posts: PostPage }) {
  const { set } = useUrlState();

  return (
    <>
      <Feed>
        {posts.items.map((p) => (
          <PostRow key={p.code} post={p} collapsible={false} commentsOpen={false} pins />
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
