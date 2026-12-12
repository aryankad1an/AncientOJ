// TBD in other phases: Problemset. No page uses this yet; it is kept for when the section is built.
/** The problemset: the list, and the lookups the pages make. */
import { countBy } from "./count";
import type { Problem } from "./model";

/** None, until the problemset is built and the API has them. */
export const PROBLEMS: Problem[] = [];

/** Organisation slugs that have published at least one problem. */
export const ORGS = Array.from(
  new Set(PROBLEMS.map((p) => p.org).filter((o): o is string => Boolean(o))),
);

export const PROBLEM_AUTHORS = Array.from(new Set(PROBLEMS.map((p) => p.author))).sort();

export const ALL_TAGS = Array.from(new Set(PROBLEMS.flatMap((p) => p.tags))).sort();

/** URL segment for a problem: `AOJ-P001` → `p001`. One function both ways. */
export const problemSlug = (code: string) =>
  code.replace(/^AOJ-/, "").toLowerCase();

export const problemHref = (code: string) => `/problemset/${problemSlug(code)}`;

export const problemsBy = (author: string) =>
  PROBLEMS.filter((p) => p.author === author);

export const PROBLEMS_PER_AUTHOR = countBy(PROBLEMS, (p) => p.author);

export const PROBLEMS_PER_ORG = countBy(
  PROBLEMS.filter((p) => p.org !== null),
  (p) => p.org as string,
);

export const problemByCode = (code: string) => PROBLEMS.find((p) => p.code === code) ?? null;
