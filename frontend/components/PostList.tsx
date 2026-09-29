"use client";

import { useEffect, useMemo } from "react";
import { POSTS_PER_AUTHOR, POST_AUTHORS, net } from "@/lib/content";
import { PostRow, entryAnchor } from "./PostRow";
import {
  BarButton,
  BarLink,
  Feed,
  FeedEmpty,
  Field,
  FilterBar,
  SelectField,
  Segmented,
} from "./ui";
import { useUrlState } from "@/lib/urlstate";
import { hasDraft, usePostDraft, usePosts } from "@/lib/posts";

const SORTS = ["newest", "oldest", "top"] as const;

export function PostList() {
  const { get, set, all, setAll, clear } = useUrlState();
  /** entries published in this browser, newest first, ahead of the shipped ones */
  const posts = usePosts();
  const draft = usePostDraft().value;

  const author = get("author");
  const wanted = get("sort") as (typeof SORTS)[number];
  const sort = SORTS.includes(wanted) ? wanted : "newest";

  /** open entries live in the address, `?read=b029`, so one can be linked to */
  const reading = all("read");
  const slug = (code: string) => code.replace("AOJ-", "").toLowerCase();
  const toggle = (code: string) =>
    setAll(
      "read",
      reading.includes(slug(code)) ? reading.filter((r) => r !== slug(code)) : [...reading, slug(code)],
    );

  // arriving on a link to an entry brings it into view; later toggles leave the scroll alone
  useEffect(() => {
    // links from when entries had tags still carry them; the address sheds them
    if (all("tag").length > 0 || get("tags") !== "") set({ tag: null, tags: null });
    const first = all("read")[0];
    if (first) document.getElementById(entryAnchor(first))?.scrollIntoView({ block: "start" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Every filter at once, in a single write to the address. */
  const reset = clear;

  const rows = useMemo(
    () =>
      posts
        .filter((p) => author === "" || p.author === author)
        .sort((a, b) => {
          // "top" ranks by the numbers printed on every row, so the order can be checked by eye
          if (sort === "top") return net(b) - net(a) || b.date.localeCompare(a.date);
          return sort === "newest"
            ? b.date.localeCompare(a.date)
            : a.date.localeCompare(b.date);
        }),
    [author, sort, posts],
  );

  return (
    <>
      <FilterBar
        end={
          <BarLink href="/blog/new">{hasDraft(draft) ? "continue draft" : "write entry"}</BarLink>
        }
        onReset={reset}
        fold
        active={author ? 1 : 0}
      >
        <Field label="Author">
          <SelectField
            value={author}
            options={POST_AUTHORS}
            onChange={(v) => set({ author: v || null })}
            meta={POSTS_PER_AUTHOR}
            searchable
            searchLabel="find an author"
          />
        </Field>
        <Field label="Sort">
          <Segmented
            options={SORTS}
            value={sort}
            onChange={(v) => set({ sort: v === "newest" ? null : v })}
          />
        </Field>
      </FilterBar>

      <Feed>
        {rows.map((p) => (
          <PostRow
            key={p.slug}
            post={p}
            open={reading.includes(slug(p.code))}
            onToggle={() => toggle(p.code)}
          />
        ))}
        {rows.length === 0 && (
          <FeedEmpty action={<BarButton onClick={reset}>clear filters</BarButton>}>
            No entries match those filters.
          </FeedEmpty>
        )}
      </Feed>
    </>
  );
}
