"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { entrySlug, type Post, type PostHead, type PostPage } from "@/lib/content";
import { PostRow, entryAnchor } from "./PostRow";
import {
  BarButton,
  BarLink,
  ConfirmButton,
  Feed,
  FeedEmpty,
  Field,
  FilterBar,
  PageHead,
  Pagination,
  SelectField,
  Segmented,
  Spot,
  SubBar,
  TextLink,
  toast,
} from "./ui";
import { useUrlState } from "@/lib/urlstate";
import { reason } from "@/lib/api";
import { useKeptDraft } from "@/lib/posts";
import { useMe } from "@/lib/session";

const SORTS = ["newest", "oldest", "top"] as const;

/**
 * The way to write. A draft comes first: carrying on with it is the filled
 * button, and a new entry, which would take its place, asks before it does.
 */
function Write() {
  const { draft, drop } = useKeptDraft(Boolean(useMe()));
  const router = useRouter();
  if (!draft) return <Spot name="write"><BarLink on href="/blog/new"><span aria-hidden>＋ </span>write entry</BarLink></Spot>;
  return (
    <>
      <Spot name="write"><BarLink on href="/blog/new">continue draft</BarLink></Spot>
      <ConfirmButton
        question="Start a new entry?"
        detail={`${draft.title.trim() ? `“${draft.title.trim()}”` : "Your draft"} will be discarded: one draft is kept at a time.`}
        confirm="discard and start"
        onConfirm={() => void drop().then(
          () => router.push("/blog/new"),
          (e) => toast(`The draft is still there. ${reason(e)}`, { error: true }),
        )}
      >
        new entry
      </ConfirmButton>
    </>
  );
}

/** The blog. Author, sort and page are in the address, and the server answers for them. */
export function PostList({
  posts,
  linked,
}: {
  posts: PostPage<Post | PostHead>;
  /** entries the address opens that are not on this page of the list */
  linked: Post[];
}) {
  const { get, set, all, setAll, clear } = useUrlState();

  const author = get("author");
  const wanted = get("sort") as (typeof SORTS)[number];
  const sort = SORTS.includes(wanted) ? wanted : "newest";

  /** open entries live in the address, `?read=b029`, so one can be linked to */
  const reading = all("read");
  const toggle = (slug: string) =>
    setAll(
      "read",
      reading.includes(slug) ? reading.filter((r) => r !== slug) : [...reading, slug],
      // the entry is already here; only the address has to know
      true,
    );

  // arriving on a link to an entry brings it into view; later toggles leave the scroll alone
  useEffect(() => {
    const first = all("read")[0];
    if (first) document.getElementById(entryAnchor(first))?.scrollIntoView({ block: "start" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** A different list: from its first page, with nothing open. */
  const show = (patch: Record<string, string | null>) => set({ page: null, read: null, ...patch });

  return (
    <main className="shelf">
      <PageHead scene="script" section="Blog" title="Entries">
        <Write />
        <TextLink href="/help/writing">how to write an entry</TextLink>
      </PageHead>
      <SubBar>
        <FilterBar
          end={
            <Field label="Sort">
              <Segmented
                options={SORTS}
                spots={{ top: "blog-sort" }}
                value={sort}
                onChange={(v) => show({ sort: v === "newest" ? null : v })}
              />
            </Field>
          }
          onReset={author || sort !== "newest" ? clear : undefined}
        >
          <Field label="Author">
            <SelectField
              value={author}
              options={posts.authors.map((a) => a.handle)}
              onChange={(v) => show({ author: v || null })}
              meta={Object.fromEntries(posts.authors.map((a) => [a.handle, String(a.count)]))}
              searchable
              searchLabel="find an author"
            />
          </Field>
        </FilterBar>
      </SubBar>

      <Feed>
        {[...linked, ...posts.items].map((p) => {
          const slug = entrySlug(p.code);
          return (
            <PostRow
              key={p.code}
              post={p}
              open={reading.includes(slug)}
              onToggle={() => toggle(slug)}
            />
          );
        })}
        {posts.total === 0 && (
          <FeedEmpty action={author && <BarButton onClick={clear}>clear filters</BarButton>}>
            {author ? "No entries match those filters." : "Nothing has been written yet."}
          </FeedEmpty>
        )}
      </Feed>
      <Pagination
        page={posts.page}
        pages={posts.pages}
        onPage={(p) => show({ page: p === 1 ? null : String(p) })}
      />
    </main>
  );
}
