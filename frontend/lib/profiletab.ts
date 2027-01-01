/** What a profile's address asks for below its card: submissions, entries, or the problems they set. */
import { briefPage } from "./brief";
import { queryPage, type Query } from "./nav";
import { read, readWriting } from "./server";

/** The section's own props; null where nothing answered. */
export async function profileTab(query: Query, handle: string) {
  if (query.tab === "blog") {
    const writing = await readWriting(handle);
    return { writing: writing ? briefPage(writing) : null };
  }
  if (query.tab === "problems") return { authored: (await read("authoredProblems", { author: handle, page: queryPage(query), per: 20 })) ?? null };
  return { page: queryPage(query) };
}

/** The same section of your own page. */
export function ownTab(query: Query) {
  if (query.tab === "blog" || query.tab === "problems") return `/profile?tab=${query.tab}${query.tab === "problems" && queryPage(query) > 1 ? `&page=${queryPage(query)}` : ""}`;
  const page = queryPage(query);
  return page > 1 ? `/profile?page=${page}` : "/profile";
}
