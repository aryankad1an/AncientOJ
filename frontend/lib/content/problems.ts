/** The problemset: the list, the statements behind it, and the lookups the pages make. */
import problemsJson from "@/data/problems.json";
import statementsJson from "@/data/statements.json";
import { countBy } from "./count";
import type { FullProblem, Problem, ProblemStatement } from "./model";

export const PROBLEMS = problemsJson as Problem[];

const STATEMENTS = statementsJson as Record<string, ProblemStatement>;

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

/** The problem page's only lookup. Returns null so the route can 404 cleanly. */
export function findProblem(slug: string): FullProblem | null {
  const wanted = slug.toLowerCase();
  const problem = PROBLEMS.find((p) => problemSlug(p.code) === wanted);
  if (!problem) return null;
  const statement = STATEMENTS[problem.code];
  if (!statement) return null;
  return { ...problem, ...statement };
}

export const problemsBy = (author: string) =>
  PROBLEMS.filter((p) => p.author === author);

export const PROBLEMS_PER_AUTHOR = countBy(PROBLEMS, (p) => p.author);

export const PROBLEMS_PER_ORG = countBy(
  PROBLEMS.filter((p) => p.org !== null),
  (p) => p.org as string,
);

export const problemByCode = (code: string) => PROBLEMS.find((p) => p.code === code) ?? null;
