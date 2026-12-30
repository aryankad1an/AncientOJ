/** A project's build: what the judge made of its tests, asked again while one runs. */
"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { ApiError, reason } from "../api";
import { labs, type Build, type TestBuild } from "./api";
import { concluded, forgetKept, indexedTerms, keep, keptOf, like, same, type Terms } from "./kept";
import type { Project } from "./model";
import { flush, look, savedProject, useTyped } from "./store";

/** How often a running build is asked about. */
export const POLL_EVERY = 600;
/** And how soon at first: a few small tests are done in a moment. */
export const POLL_FIRST = 200;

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
function builtFrom(id: string, build: Build, project: Project, last: Held["terms"]): Held["terms"] {
  const terms = new Map<string, Terms>();
  const current = indexedTerms(project);
  for (const t of build.tests) {
    const now = current.get(t.id);
    const was = last.get(t.id);
    if (!t.stale && now) {
      terms.set(t.id, now);
      if (build.state === "done") keep(id, now, t);
    } else if (was && now && !same(was, now)) terms.set(t.id, was);
  }
  return terms;
}

/**
 * The build beside the project as it is typed: a test is stale from the edit,
 * and good again once it is undone, or once it is back to anything it was run as.
 */
function beside(id: string, build: Build, project: Project | null, terms: Held["terms"]): Build {
  if (!project) return build;
  let moved = false;
  const current = indexedTerms(project);
  const tests = build.tests.map((t) => {
    const was = terms.get(t.id);
    const now = current.get(t.id);
    if (!now) return t;
    current.delete(t.id);
    const staleValid = was ? !like(was.valid, now.valid) : t.staleValid;
    const staleVerdict = was ? !like(was.verdict, now.verdict) : t.staleVerdict;
    const stale = was ? staleValid || staleVerdict : t.stale;
    const past = stale && keptOf(id, t.id, now);
    if (!past && stale === t.stale && staleValid === t.staleValid && staleVerdict === t.staleVerdict) return t;
    moved = true;
    return past || { ...t, stale, staleValid, staleVerdict };
  });
  // one taken out and put back has no result of its own any more
  for (const [test, now] of current) {
    const past = keptOf(id, test, now);
    if (past) moved = !!tests.push(past);
  }
  if (!moved) return build;
  // what stopped the last run is gone from the project, and every test stands without it
  const stands = build.state === "failed" && tests.some((t) => t.kept) && tests.every((t) => !t.stale && concluded(t));
  return { ...build, tests, ...(stands ? { state: "done", message: null } : null) };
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
    else if (project && savedProject(id) === project) hold(id, { build, error: "", terms: builtFrom(id, build, project, terms) });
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
    // the tests are run as they are saved, so the page is brought up to that first
    await flush(id);
    await look(id);
    if (requests.get(id) !== request) return;
    const build = keeping(await labs.build(id, tests), previous);
    if (requests.get(id) !== request) return;
    hold(id, { build, error: "" });
    follow(id, build, POLL_FIRST);
  } catch (e) {
    if (requests.get(id) !== request) return;
    hold(id, { build: previous, error: reason(e) });
    requests.delete(id);
    // somebody else may have set them running, which this page then follows as its own
    if (e instanceof ApiError && e.status === 409) {
      asked.delete(id);
      await readBuild(id);
      asked.add(id);
      if (held.get(id)?.build?.state === "running") return;
      hold(id, { error: reason(e) });
    }
    ended(id);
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
  forgetKept();
  emit();
}

/**
 * The project's build, its tests by id, and why the last call failed. It is read
 * again for another `revision`, and once somebody has run the tests, at `built`.
 */
export function useBuild(id: string, revision?: number, built?: string | null) {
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
  }, [id, revision, built]);
  const project = useTyped(id);
  const build = useMemo(() => beside(id, h.build ?? IDLE, project, h.terms), [id, h.build, h.terms, project]);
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
