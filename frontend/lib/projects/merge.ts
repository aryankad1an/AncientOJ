/**
 * Two people's edits to one project, put together. The parts that stand on
 * their own are compared one by one: each field of the statement and of the
 * details, and each test. A program is taken whole, with its language.
 */
import { testNames } from "../labs";
import type { Project } from "./model";
import type { Patch, Stored } from "./api";

type Test = Project["tests"][number];

/** Part of a project that stands on its own: a whole key of it, or in one a field, a test, or the order of the tests. */
export type Part = {
  key: keyof Patch;
  /** the field, or the test's id */
  at?: string;
  /** what the setter knows it as */
  what: string;
};
export type Side = "mine" | "theirs";
/** A part both sides changed in different ways, with what each has of it, for the setter to pick from. */
export type Clash = Part & { mine: unknown; theirs: unknown; pick?: Side };

/** Stands for the order of the tests, where a test's id would be: no id has a space at its end. */
const ORDER = "order ";

const CALLED: Partial<Record<string, string>> = {
  name: "project name",
  format: "input format",
  origin: "source",
  timeMs: "time limit",
  memoryMb: "memory limit",
  coauthors: "co-authors",
};
const called = (key: string) => CALLED[key] ?? key;

/** Are they the same to the service, which keeps no order of keys and no field that is not there? */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return (a ?? null) === (b ?? null);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) return false;
  const [x, y] = [a, b] as Record<string, unknown>[];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => same(x[k], y[k]));
}

export const pick = (from: Patch, keys: string[]): Patch =>
  Object.fromEntries(keys.map((k) => [k, from[k as keyof Patch]]));

/** What of `patch` is not in `base` already, or nothing. */
export function changed(base: Patch, patch: Patch): Patch | null {
  const keys = Object.keys(patch).filter((k) => !same(base[k as keyof Patch], patch[k as keyof Patch]));
  return keys.length ? pick(patch, keys) : null;
}

/** What a project has of one part. */
export function partOf(project: Stored, { key, at }: Part): unknown {
  if (at === undefined) return project[key];
  if (key !== "tests") return (project[key] as unknown as Record<string, unknown>)[at];
  if (at === ORDER) return project.tests.map((t) => t.id);
  const i = project.tests.findIndex((t) => t.id === at);
  return { i, test: project.tests[i] };
}

/** The edit that gives a project another's part. */
export function withPart(project: Stored, { key, at }: Part, value: unknown): Patch {
  if (at === undefined) return { [key]: value };
  if (key !== "tests") return { [key]: { ...(project[key] as object), [at]: value } };
  const { tests } = project;
  if (at === ORDER) {
    // tests that were not there to be ordered stay where they are
    const place = new Map((value as string[]).map((id, i) => [id, i]));
    const moved = tests.filter((t) => place.has(t.id)).sort((a, b) => place.get(a.id)! - place.get(b.id)!);
    return { tests: tests.map((t) => (place.has(t.id) ? moved.shift()! : t)) };
  }
  const { i, test } = value as { i: number; test?: Test };
  const now = tests.findIndex((t) => t.id === at);
  const next = [...tests];
  next.splice(now < 0 ? i : now, now < 0 ? 0 : 1, ...(test ? [test] : []));
  return { tests: next };
}

/** Notes what both sides changed in different ways. */
type Note = (part: Part) => void;

/** One value, changed by one side, or by both in the same way. */
function settle<T>(base: T, mine: T, theirs: T, part: Part, note: Note): T {
  if (same(mine, base)) return theirs;
  if (!same(theirs, base) && !same(mine, theirs)) note(part);
  return mine;
}

/** An object whose fields are edited apart. */
function fields<T extends object>(key: keyof Patch, base: T, mine: T, theirs: T, note: Note): T {
  const keys = Object.keys({ ...theirs, ...mine }) as (keyof T & string)[];
  return Object.fromEntries(
    keys.map((k) => [k, settle(base[k], mine[k], theirs[k], { key, at: k, what: called(k) }, note)]),
  ) as T;
}

function tests(base: Test[], mine: Test[], theirs: Test[], note: Note): Test[] {
  const [b, m, t] = [base, mine, theirs].map((list) => new Map(list.map((x) => [x.id, x])));
  // tests are told apart by id, so two with the same one can only be compared as a list
  if (b.size < base.length || m.size < mine.length || t.size < theirs.length)
    return settle(base, mine, theirs, { key: "tests", what: "tests" }, note);

  const names = testNames(base);
  const merged = new Map<string, Test>();
  for (const id of new Set([...m.keys(), ...t.keys()])) {
    const [was, ours, other] = [b.get(id), m.get(id), t.get(id)];
    const kept = settle(was, ours, other, { key: "tests", at: id, what: names.get(id) ?? "tests" }, note);
    if (kept) merged.set(id, kept);
  }

  // the order is one side's too; what only the other side has goes after the test it follows there
  const shared = (list: Test[]) => list.map((x) => x.id).filter((id) => b.has(id) && m.has(id) && t.has(id));
  const moved = settle(shared(base), shared(mine), shared(theirs), { key: "tests", at: ORDER, what: "order of the tests" }, note);
  const [first, second] = same(moved, shared(theirs)) ? [theirs, mine] : [mine, theirs];
  const order = first.map((x) => x.id);
  second.forEach(({ id }, i) => {
    if (!order.includes(id)) order.splice(i ? order.indexOf(second[i - 1].id) + 1 : 0, 0, id);
  });
  return order.flatMap((id) => merged.get(id) ?? []);
}

/**
 * `mine`, edits made on `base`, carried over to `theirs`. Where both changed
 * one part it has mine for now, and `clashes` has both, for the setter to pick.
 */
export function mergeEdits(base: Stored, mine: Patch, theirs: Stored): { patch: Patch; clashes: Clash[] } {
  const parts: Part[] = [];
  const note: Note = (part) => parts.push(part);
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(mine) as (keyof Patch)[]) {
    patch[key] =
      key === "doc" ? fields(key, base.doc, mine.doc!, theirs.doc, note)
      : key === "meta" ? fields(key, base.meta, mine.meta!, theirs.meta, note)
      : key === "tests" ? tests(base.tests, mine.tests!, theirs.tests, note)
      : settle<unknown>(base[key], mine[key], theirs[key], { key, what: called(key) }, note);
  }
  const merged = { ...theirs, ...patch } as Stored;
  return { patch: patch as Patch, clashes: parts.map((p) => ({ ...p, mine: partOf(merged, p), theirs: partOf(theirs, p) })) };
}
