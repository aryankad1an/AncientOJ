"use client";

import { useLayoutEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PostRow, type Relist } from "./PostRow";
import { HomeSidebar } from "./HomeSidebar";
import styles from "./HomeSidebar.module.css";
import { Feed, FeedEmpty, Pagination } from "./ui";
import type { PostPage } from "@/lib/content";
import { api } from "@/lib/api";
import { HOME, homeKey } from "@/lib/query";
import { useRouter } from "next/navigation";

/**
 * The home feed: featured entry previews, a page at a time, what is pinned
 * first, the latest pin first. The page the server rendered seeds the cache;
 * an entry deleted from it is fetched again from there, not by the router.
 */
export function FeaturedFeed({ posts, requestedAt }: { posts: PostPage; requestedAt?: number }) {
  const router = useRouter();
  const requestedPage = useRef<number | null>(null);
  const client = useQueryClient();
  const key = homeKey(posts.page);
  const { data = posts } = useQuery({
    queryKey: key,
    queryFn: () => api.homePage(posts.page),
    initialData: posts,
    initialDataUpdatedAt: requestedAt,
  });

  // a page the server renders again (after a delete, say) is the latest there is
  const rendered = useRef<PostPage | null>(null);
  useLayoutEffect(() => {
    if (rendered.current === posts) return;
    rendered.current = posts;
    const key = homeKey(posts.page);
    const current = client.getQueryState(key);
    if (current?.data === posts || (requestedAt && current && current.dataUpdatedAt > requestedAt)) return;
    client.setQueryData(key, posts, { updatedAt: requestedAt });
  }, [client, posts, requestedAt]);

  // a delete fetches the list again, not the page
  const relist: Relist = () => client.invalidateQueries({ queryKey: HOME });

  // Only a pager click starts a new page at the top. Index links have
  // fragment targets and back/forward navigation restores its own position.
  useLayoutEffect(() => {
    if (requestedPage.current !== data.page) return;
    requestedPage.current = null;
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [data.page]);

  return (
    <>
      <div className={styles.home}>
        <Feed>
          {data.items.map((p) => (
            <PostRow key={p.code} post={p} collapsible={false} pins relist={relist} />
          ))}
          {data.total === 0 && <FeedEmpty>Nothing is featured yet.</FeedEmpty>}
        </Feed>
        <HomeSidebar posts={data} />
      </div>
      <Pagination
        page={data.page}
        pages={data.pages}
        keepPosition={false}
        onPage={(p) => {
          requestedPage.current = p;
          router.push(p === 1 ? "/" : `/?page=${p}`, { scroll: false });
        }}
      />
    </>
  );
}
