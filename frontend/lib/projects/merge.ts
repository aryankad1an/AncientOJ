/**
 * Two people's edits to one project, put together. The parts that stand on
 * their own are compared one by one: each field of the statement and of the
 * details, and each test. A program is taken whole, with its language.
 */
import { testNames } from "../labs";
import type { Project } from "./model";
import type { Patch, Stored } from "./api";

type Test = Project["tests"][number];
/** Notes what both sides changed in different ways, for the setter to settle. */
type Clash = (what: string) => void;

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** One value, changed by one side, or by both in the same way. */
function pick<T>(base: T, mine: T, theirs: T, what: string, clash: Clash): T {
  if (same(mine, base)) return theirs;
  if (!same(theirs, base) && !same(mine, theirs)) clash(what);
  return mine;
}

/** An object whose fields are edited apart. */
function fields<T extends object>(base: T, mine: T, theirs: T, clash: Clash): T {
  const keys = Object.keys({ ...theirs, ...mine }) as (keyof T)[];
  return Object.fromEntries(keys.map((k) => [k, pick(base[k], mine[k], theirs[k], String(k), clash)])) as T;
}

function tests(base: Test[], mine: Test[], theirs: Test[], clash: Clash): Test[] {
  const [b, m, t] = [base, mine, theirs].map((list) => new Map(list.map((x) => [x.id, x])));
  // tests are told apart by id, so two with the same one can only be compared as a list
  if (b.size < base.length || m.size < mine.length || t.size < theirs.length) return pick(base, mine, theirs, "tests", clash);

  const names = testNames(base);
  const merged = new Map<string, Test>();
  for (const id of new Set([...m.keys(), ...t.keys()])) {
    const [was, ours, other] = [b.get(id), m.get(id), t.get(id)];
    const kept = pick(was, ours, other, names.get(id) ?? "tests", clash);
    if (kept) merged.set(id, kept);
  }

  // the order is one side's too; what only the other side has goes after the test it follows there
  const shared = (list: Test[]) => list.map((x) => x.id).filter((id) => b.has(id) && m.has(id) && t.has(id));
  const moved = pick(shared(base), shared(mine), shared(theirs), "the order of the tests", clash);
  const [first, second] = same(moved, shared(theirs)) ? [theirs, mine] : [mine, theirs];
  const order = first.map((x) => x.id);
  second.forEach(({ id }, i) => {
    if (!order.includes(id)) order.splice(i ? order.indexOf(second[i - 1].id) + 1 : 0, 0, id);
  });
  return order.flatMap((id) => merged.get(id) ?? []);
}

/** `mine`, edits made on `base`, carried over to `theirs`; `clashes` names what only the setter can settle. */
export function mergeEdits(base: Stored, mine: Patch, theirs: Stored): { patch: Patch; clashes: string[] } {
  const clashes: string[] = [];
  const clash: Clash = (what) => {
    if (!clashes.includes(what)) clashes.push(what);
  };
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(mine) as (keyof Patch)[]) {
    patch[key] =
      key === "doc" ? fields(base.doc, mine.doc!, theirs.doc, clash)
      : key === "meta" ? fields(base.meta, mine.meta!, theirs.meta, clash)
      : key === "tests" ? tests(base.tests, mine.tests!, theirs.tests, clash)
      : pick<unknown>(base[key], mine[key], theirs[key], key, clash);
  }
  return { patch: patch as Patch, clashes };
}
