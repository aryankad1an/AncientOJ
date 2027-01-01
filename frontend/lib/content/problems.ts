/** The problemset: the list, and the lookups the pages make. */
import { countBy } from "./count";
import type { Problem } from "./model";

/** What a filter calls belonging to no organisation, i.e. published in the open. */
export const NO_ORG = "none";

/** The GraphQL problemset search accepts at most this many characters. */
export const PROBLEM_SEARCH_LIMIT = 120;
export const problemSearchTooLong = (q: string) =>
  q.length > PROBLEM_SEARCH_LIMIT && [...q].length > PROBLEM_SEARCH_LIMIT;

/** What the problemset's filters offer, and how many problems each choice has. */
export function problemFacets(problems: Problem[]) {
  const set = (xs: string[]) => Array.from(new Set(xs)).sort();
  return {
    orgs: set(problems.flatMap((p) => (p.org ? [p.org] : []))),
    authors: set(problems.map((p) => p.author)),
    perAuthor: countBy(problems, (p) => p.author),
    perOrg: countBy(problems, (p) => p.org ?? NO_ORG),
  };
}

/** `AOJ-P001` as a reader sees it, `P001`; an address spells it `p001`. */
export const problemNo = (code: string) => code.replace("AOJ-", "");

export const problemHref = (code: string) => `/problemset/${problemNo(code).toLowerCase()}`;
/** The version of a problem that waits for approval, for those who may see it. */
export const waitingHref = (code: string) => `${problemHref(code)}?version=waiting`;
