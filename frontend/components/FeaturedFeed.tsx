"use client";

import { useLayoutEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PostRow, type Relist } from "./PostRow";
import { Feed, FeedEmpty, Pagination } from "./ui";
import type { PostPage } from "@/lib/content";
import { api } from "@/lib/api";
import { HOME, homeKey } from "@/lib/query";
import { useUrlState } from "@/lib/urlstate";

/**
 * The home feed: featured entries in full, a page at a time, what is pinned
 * first, the latest pin first. The page the server rendered seeds the cache;
 * what an operator does to it is fetched again from there, not by the router.
 */
export function FeaturedFeed({ posts }: { posts: PostPage }) {
  const { set } = useUrlState();
  const client = useQueryClient();
  const key = homeKey(posts.page);
  const { data = posts } = useQuery({
    queryKey: key,
    queryFn: () => api.homePage(posts.page),
    initialData: posts,
  });

  // a page the server renders again (after a delete, say) is the latest there is
  const rendered = useRef(posts);
  useLayoutEffect(() => {
    if (rendered.current === posts) return;
    rendered.current = posts;
    client.setQueryData(homeKey(posts.page), posts);
  }, [client, posts]);

  const relist: Relist = async (pinned) => {
    await client.cancelQueries({ queryKey: HOME });
    if (pinned) {
      // it heads the first page at once, the latest pin; from any other it is gone
      client.setQueryData<PostPage>(key, (was) => {
        if (!was) return was;
        const rest = was.items.filter((p) => p.code !== pinned.code);
        return { ...was, items: was.page === 1 ? [{ ...pinned }, ...rest] : rest };
      });
    }
    // every page of it again, in its new order; this one is waited for
    await client.invalidateQueries({ queryKey: HOME });
  };

  return (
    <>
      <Feed>
        {data.items.map((p) => (
          <PostRow key={p.code} post={p} collapsible={false} pins relist={relist} />
        ))}
        {data.total === 0 && <FeedEmpty>Nothing is featured yet.</FeedEmpty>}
      </Feed>
      <Pagination
        page={data.page}
        pages={data.pages}
        onPage={(p) => set({ page: p === 1 ? null : String(p) })}
      />
    </>
  );
}
