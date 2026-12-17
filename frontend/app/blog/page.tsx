import { PostList } from "@/components/PostList";
import { Unreachable } from "@/components/Unreachable";
import { entrySlug } from "@/lib/content";
import { briefPage } from "@/lib/brief";
import { queryAll, queryOne, queryPage, type Query } from "@/lib/nav";
import { read } from "@/lib/server";

export const metadata = { title: "Blog — AncientOJ" };

const PER_PAGE = 20;

export default async function BlogPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const author = queryOne(query, "author");
  const sort = queryOne(query, "sort");

  // Include enough unique links for a full page and five entries that moved off it.
  const reading = new Set(queryAll(query, "read").filter((code) => /^b[0-9]{1,9}$/.test(code)));
  const codes = [...new Set([...reading].map((code) => Number(code.slice(1))))].slice(0, PER_PAGE + 5);
  const result = await read("blogPage", {
    codes: codes.map((number) => `b${number}`),
    per: PER_PAGE,
    page: queryPage(query),
    author: /^[\w.-]{1,24}$/.test(author) ? author : undefined,
    sort: sort === "oldest" || sort === "top" ? sort : undefined,
  });
  if (!result) return <Unreachable />;
  const { linked, ...posts } = result;

  return <PostList posts={briefPage(posts, (p) => reading.has(entrySlug(p.code)))} linked={linked} />;
}
