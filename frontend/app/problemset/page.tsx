import { redirect } from "next/navigation";
import { ProblemTable } from "@/components/ProblemTable";
import { Unreachable } from "@/components/Unreachable";
import { problemSearchTooLong } from "@/lib/content";
import { queryOne, queryPage, type Query } from "@/lib/nav";
import { read } from "@/lib/server";

export const metadata = { title: "Problemset — AncientOJ" };

const PER_PAGE = 20;
const SORTS = ["code", "title", "author", "solved", "ac", "added"] as const;

/** A page of the problemset; the filters and the sort live in the address, and the server answers for them. */
export default async function ProblemsetPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const q = queryOne(query, "q");
  const org = queryOne(query, "org");
  const author = queryOne(query, "author");
  const sort = queryOne(query, "sort");
  const dir = queryOne(query, "dir");
  const tooLong = problemSearchTooLong(q);
  const validOrg = !!org && org.length <= 64 && !org.includes("\0");
  const validAuthor = /^[\w.-]{1,24}$/.test(author);
  const problems = await read("problemset", {
    page: queryPage(query),
    per: PER_PAGE,
    ...(q && !tooLong ? { q } : {}),
    ...(validOrg ? { org } : {}),
    ...(validAuthor ? { author } : {}),
    ...(queryOne(query, "show") === "waiting" ? { show: "waiting" as const } : {}),
    ...(SORTS.includes(sort as (typeof SORTS)[number]) ? { sort: sort as (typeof SORTS)[number] } : {}),
    ...(dir === "asc" || dir === "desc" ? { dir } : {}),
  });
  if (!problems) return <Unreachable />;

  // Facets cover the entire visible problemset. A link to a filter that no
  // longer exists should reach the remaining problems, not an empty list
  // whose controls claim to be unfiltered.
  const staleOrg = org && (!validOrg || !problems.orgs.some((o) => o.name === org));
  const staleAuthor = author && (!validAuthor || !problems.authors.some((a) => a.handle === author));
  if (staleOrg || staleAuthor) {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (org && !staleOrg) params.set("org", org);
    if (author && !staleAuthor) params.set("author", author);
    if (queryOne(query, "show") === "waiting" && problems.waiting) params.set("show", "waiting");
    if (SORTS.includes(sort as (typeof SORTS)[number])) params.set("sort", sort);
    if (dir === "asc" || dir === "desc") params.set("dir", dir);
    redirect(params.size ? `/problemset?${params}` : "/problemset");
  }

  // Keep the facets for editing an overlong search, but never present the
  // unfiltered rows (or their pager) as the answer to it.
  return <ProblemTable problems={tooLong ? { ...problems, items: [], total: 0, page: 1, pages: 1 } : problems} />;
}
