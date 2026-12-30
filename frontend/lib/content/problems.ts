/** The problemset: the list, and the lookups the pages make. */
import { countBy } from "./count";
import type { Problem } from "./model";

/** None: the problemset comes from the API. Edu and Organisations, not built yet, look here. */
export const PROBLEMS: Problem[] = [];

/** What the problemset's filters offer, and how many problems each choice has. */
export function problemFacets(problems: Problem[]) {
  const set = (xs: string[]) => Array.from(new Set(xs)).sort();
  return {
    orgs: set(problems.flatMap((p) => (p.org ? [p.org] : []))),
    authors: set(problems.map((p) => p.author)),
    tags: set(problems.flatMap((p) => p.tags)),
    perAuthor: countBy(problems, (p) => p.author),
    perOrg: countBy(problems, (p) => p.org ?? ""),
  };
}

/** URL segment for a problem: `AOJ-P001` → `p001`. One function both ways. */
export const problemSlug = (code: string) =>
  code.replace(/^AOJ-/, "").toLowerCase();

export const problemHref = (code: string) => `/problemset/${problemSlug(code)}`;
/** The version of a problem that waits for approval, for those who may see it. */
export const waitingHref = (code: string) => `${problemHref(code)}?version=waiting`;

export const PROBLEMS_PER_ORG = countBy(
  PROBLEMS.filter((p) => p.org !== null),
  (p) => p.org as string,
);

export const problemByCode = (code: string) => PROBLEMS.find((p) => p.code === code) ?? null;
