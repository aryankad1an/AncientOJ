/** A project's build: what the judge made of its tests, asked again while one runs. */
"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { ApiError, reason } from "../api";
import { labs, type Build, type TestBuild } from "./api";
import type { Project } from "./model";
import { validates } from "./rules";
import { flush, savedProject, useTyped } from "./store";

/** How often a running build is asked about. */
export const POLL_EVERY = 600;
/** And how soon at first: a few small tests are done in a moment. */
export const POLL_FIRST = 200;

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
type Terms = ReturnType<typeof termsOf>;
const indexedTerms = (p: Project) => new Map(p.tests.map((test) => [test.id, termsOf(p, test)]));
const like = (a: unknown[], b: unknown[]) => a.every((x, i) => x === b[i]);
const same = (a: Terms, b: Terms) => like(a.valid, b.valid) && like(a.verdict, b.verdict);

/**
 * `only` names the tests the last build was asked for; null is all of them.
 * `terms` is what each test was built from, so an edit shows before it is saved.
 */
type Held = { build: Build | null; error: string; only: string[] | null; terms: ReadonlyMap<string, Terms> };

const IDLE: Build = { state: "idle", step: "", done: 0, of: 0, message: null, tests: [] };
const held = new Map<string, Held>();
const requests = new Map<string, symbol>();
const refresh = new Set<string>();
const polls = new Map<string, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();
/** builds started from this page, which is told how they end */
const asked = new Set<string>();
type Ended = Held & { id: string };
const waiting = new Set<(e: Ended) => void>();
const NONE: Held = { build: null, error: "", only: null, terms: new Map() };

const emit = () => listeners.forEach((l) => l());
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

function hold(id: string, next: Partial<Held>) {
  held.set(id, { ...(held.get(id) ?? NONE), ...next });
  emit();
}

/** Calls `fn` when a build started from this page ends, however it does. */
export function onBuildEnd(fn: (e: Ended) => void) {
  waiting.add(fn);
  return () => {
    waiting.delete(fn);
  };
}

function ended(id: string) {
  if (!asked.delete(id)) return;
  const h = held.get(id) ?? NONE;
  waiting.forEach((fn) => fn({ ...h, id }));
}

/** While a build runs, each test keeps what the last one made of it, so nothing on the page is emptied and filled again. */
const keeping = (build: Build, last: Build | null | undefined): Build =>
  build.state === "running" && last ? { ...build, tests: last.tests } : build;

/** What each test was built from, where Labs' word on what is stale was about the project the page holds. */
function builtFrom(build: Build, project: Project, last: Held["terms"]): Held["terms"] {
  const terms = new Map<string, Terms>();
  const current = indexedTerms(project);
  for (const { id, stale } of build.tests) {
    const now = current.get(id);
    const was = last.get(id);
    if (!stale && now) terms.set(id, now);
    else if (was && now && !same(was, now)) terms.set(id, was);
  }
  return terms;
}

/** The build beside the project as it is typed: a test is stale from the edit, and good again once it is undone. */
function beside(build: Build, project: Project | null, terms: Held["terms"]): Build {
  if (!project) return build;
  let moved = false;
  const current = indexedTerms(project);
  const tests = build.tests.map((t) => {
    const was = terms.get(t.id);
    const now = was && current.get(t.id);
    if (!was || !now) return t;
    const staleValid = !like(was.valid, now.valid);
    const staleVerdict = !like(was.verdict, now.verdict);
    if (staleValid === t.staleValid && staleVerdict === t.staleVerdict) return t;
    moved = true;
    return { ...t, stale: staleValid || staleVerdict, staleValid, staleVerdict };
  });
  return moved ? { ...build, tests } : build;
}

/** Keeps asking while the build runs, and stops once it ends. */
function follow(id: string, build: Build, after = POLL_EVERY) {
  const t = polls.get(id);
  if (t) clearTimeout(t);
  polls.delete(id);
  if (build.state !== "running") return ended(id);
  polls.set(
    id,
    setTimeout(() => void readBuild(id), after),
  );
}

export async function readBuild(id: string) {
  if (requests.has(id)) return;
  const request = Symbol();
  requests.set(id, request);
  try {
    const { build: last, terms } = held.get(id) ?? NONE;
    const project = savedProject(id);
    let build: Build;
    if (last?.state === "running") {
      const progress = await labs.progress(id);
      if (requests.get(id) !== request) return;
      build = progress.state === "running" ? keeping({ ...progress, tests: [] }, last) : keeping(await labs.readBuild(id), last);
    } else {
      build = await labs.readBuild(id);
    }
    if (requests.get(id) !== request) return;
    if (build.state === "running") hold(id, { build, error: "" });
    else if (project && savedProject(id) === project) hold(id, { build, error: "", terms: builtFrom(build, project, terms) });
    // read under an edit: what was known stands, unless these are new results
    else hold(id, { build, error: "", terms: last?.state === "running" ? NONE.terms : terms });
    follow(id, build);
  } catch (e) {
    if (requests.get(id) !== request) return;
    const build = held.get(id)?.build ?? null;
    const retry = !(e instanceof ApiError) || !e.status || e.status >= 500;
    hold(id, { build: retry ? build : null, error: reason(e) });
    if (retry && build) follow(id, build);
    else ended(id);
  } finally {
    if (requests.get(id) === request) {
      requests.delete(id);
      if (refresh.delete(id)) void readBuild(id);
    }
  }
}

/** A new build supersedes any earlier poll, including an initial idle response. */
export async function startBuild(id: string, tests?: string[]) {
  asked.add(id);
  if (held.get(id)?.build?.state === "running") return;
  const request = Symbol();
  requests.set(id, request);
  refresh.delete(id);
  const previous = held.get(id)?.build ?? null;
  hold(id, {
    build: keeping({ ...IDLE, state: "running", of: tests?.length ?? 0 }, previous),
    error: "",
    only: tests ?? null,
  });
  try {
    await flush(id);
    if (requests.get(id) !== request) return;
    const build = keeping(await labs.build(id, tests), previous);
    if (requests.get(id) !== request) return;
    hold(id, { build, error: "" });
    follow(id, build, POLL_FIRST);
  } catch (e) {
    if (requests.get(id) !== request) return;
    hold(id, { build: previous, error: reason(e) });
    if (e instanceof ApiError && e.status === 409) {
      requests.delete(id);
      await readBuild(id);
    } else ended(id);
  } finally {
    if (requests.get(id) === request) requests.delete(id);
  }
}

/** Runs the tests that have not been run as they are now saved, and waits until they have been. */
export async function runChanged(id: string) {
  // a second look, for what changed while a build that was already under way ran
  for (let looks = 0; looks < 2; looks++) {
    const [build, { tests }] = await Promise.all([labs.readBuild(id), labs.read(id)]);
    const built = byTest(build);
    const changed = tests.filter((t) => built[t.id]?.stale !== false).map((t) => t.id);
    if (build.state !== "running" && !changed.length) return;
    await new Promise<void>((done) => {
      const off = onBuildEnd((e) => {
        if (e.id !== id) return;
        off();
        done();
      });
      void startBuild(id, changed.length === tests.length ? undefined : changed);
    });
  }
}

/** Forgets every build; for tests. */
export function resetBuilds() {
  polls.forEach((t) => clearTimeout(t));
  polls.clear();
  requests.clear();
  refresh.clear();
  held.clear();
  asked.clear();
  emit();
}

/** The project's build, its tests by id, and why the last call failed. */
export function useBuild(id: string, revision?: number) {
  const h = useSyncExternalStore(
    subscribe,
    () => held.get(id) ?? NONE,
    () => NONE,
  );
  useEffect(() => {
    // A save may invalidate previously accepted tests. The service computes
    // staleness from the saved document, including the reference solution.
    if (revision !== undefined && held.get(id)?.build?.state !== "running") {
      if (requests.has(id)) refresh.add(id);
      else void readBuild(id);
    } else if (!held.has(id)) void readBuild(id);
  }, [id, revision]);
  const project = useTyped(id);
  const build = useMemo(() => beside(h.build ?? IDLE, project, h.terms), [h.build, h.terms, project]);
  return { build, tests: byTest(build), error: h.error, only: h.only, running: build.state === "running" };
}

/** The build's tests, by id; stable for the same build. */
const maps = new WeakMap<Build, Record<string, TestBuild>>();
export function byTest(build: Build): Record<string, TestBuild> {
  let m = maps.get(build);
  if (!m) {
    m = Object.fromEntries(build.tests.map((t) => [t.id, t]));
    maps.set(build, m);
  }
  return m;
}
