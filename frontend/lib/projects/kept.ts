/** Results of earlier runs, kept in this tab so that a change taken back needs no run of its own. */
import type { TestBuild } from "./api";
import type { Project } from "./model";
import { validates } from "./rules";

/** Everything that decides a test's build, as `fingerprint` in `labs/src/build.rs` has it: what the validator's word hangs on, and what the verdict does. */
const termsOf = (p: Project, t: Project["tests"][number]) => {
  const { checker: c, solution: s, validator: v, meta } = p;
  const checked = validates(p);
  const input = [t.origin, t.input, t.lang, t.code, t.seed];
  return {
    valid: [...input, checked && v.lang, checked && v.code],
    verdict: [
      ...input, t.answer, t.expected, s.lang, s.code,
      c.mode, c.builtin, c.eps, c.lang, c.code, c.reads, meta.timeMs, meta.memoryMb,
    ],
  };
};
export type Terms = ReturnType<typeof termsOf>;
export const indexedTerms = (p: Project) => new Map(p.tests.map((test) => [test.id, termsOf(p, test)]));
export const like = (a: unknown[], b: unknown[]) => a.every((x, i) => x === b[i]);
export const same = (a: Terms, b: Terms) => like(a.valid, b.valid) && like(a.verdict, b.verdict);

/** The most characters kept, of every project together: 32 MB at the two bytes one takes at most. */
export const KEPT_MOST = 16 << 20;

type Kept = { at: string; terms: Terms; test: TestBuild; size: number };
const kept = new Map<string, Kept[]>();
/** the one longest unused first */
const order = new Set<Kept>();
let held = 0;

const place = (project: string, test: string) => `${project}/${test}`;
const lengthOf = (of: unknown[]) => of.reduce<number>((n, x) => n + (typeof x === "string" ? x.length : 0), 0);

function drop(k: Kept) {
  order.delete(k);
  held -= k.size;
  const rest = kept.get(k.at)!.filter((x) => x !== k);
  if (rest.length) kept.set(k.at, rest);
  else kept.delete(k.at);
}

/** Did the run come to anything on this test, or stop before it did? */
export const concluded = (t: TestBuild) => !!(t.verdict || t.fault || t.message);

/** Keeps what a run made of a test out of `terms`; the longest unused go once there is too much. */
export function keep(project: string, terms: Terms, test: TestBuild) {
  if (!concluded(test)) return;
  const at = place(project, test.id);
  const old = kept.get(at)?.find((k) => same(k.terms, terms));
  if (old) drop(old);
  const size = lengthOf(Object.values(test)) + lengthOf(terms.valid) + lengthOf(terms.verdict);
  const made = { at, terms, test: { ...test, kept: true }, size };
  kept.set(at, [...(kept.get(at) ?? []), made]);
  order.add(made);
  held += size;
  for (const k of order) {
    if (held <= KEPT_MOST) break;
    drop(k);
  }
}

/** What an earlier run made of the test as it is now, if that is still here. */
export function keptOf(project: string, test: string, terms: Terms): TestBuild | undefined {
  const found = kept.get(place(project, test))?.find((k) => same(k.terms, terms));
  if (!found) return undefined;
  order.delete(found);
  order.add(found);
  return found.test;
}

export function forgetKept() {
  kept.clear();
  order.clear();
  held = 0;
}
