import { PostList } from "@/components/PostList";
import { Unreachable } from "@/components/Unreachable";
import { entrySlug, type Post } from "@/lib/content";
import { briefPage } from "@/lib/brief";
import { queryAll, queryOne, queryPage, type Query } from "@/lib/nav";
import { read } from "@/lib/server";

export const metadata = { title: "Blog — AncientOJ" };

const PER_PAGE = 20;

export default async function BlogPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const author = queryOne(query, "author");
  const sort = queryOne(query, "sort");

  const posts = await read("posts", {
    per: PER_PAGE,
    page: queryPage(query),
    author: /^[\w.-]{1,24}$/.test(author) ? author : undefined,
    sort: sort === "oldest" || sort === "top" ? sort : undefined,
  });
  if (!posts) return <Unreachable />;

  // a link to an entry works whichever page of the list it has moved to
  const reading = new Set(queryAll(query, "read"));
  const here = new Set(posts.items.map((p) => entrySlug(p.code)));
  const elsewhere = [...reading]
    .filter((r) => /^b\d+$/.test(r) && !here.has(r))
    .slice(0, 5);
  const linked = await Promise.all(elsewhere.map((r) => read("post", { code: r })));

  // `b29` and `b029` are one entry, and it may be on the page after all
  const found = new Map<string, Post>();
  for (const p of linked) if (p && !here.has(entrySlug(p.code))) found.set(p.code, p);

  return (
    <PostList
      posts={briefPage(posts, (p) => reading.has(entrySlug(p.code)))}
      linked={[...found.values()]}
    />
  );
}
