/** A project's build: what the judge made of its tests, asked again while one runs. */
"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ApiError, reason } from "../api";
import { labs, type Build, type TestBuild } from "./api";
import { flush } from "./store";

/** How often a running build is asked about. */
export const POLL_EVERY = 600;

type Held = { build: Build | null; error: string };

const IDLE: Build = { state: "idle", step: "", done: 0, of: 0, message: null, tests: [] };
const held = new Map<string, Held>();
const requests = new Map<string, symbol>();
const refresh = new Set<string>();
const polls = new Map<string, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();
const NONE: Held = { build: null, error: "" };

const emit = () => listeners.forEach((l) => l());
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

function hold(id: string, next: Held) {
  held.set(id, next);
  emit();
}

/** Keeps asking while the build runs, and stops once it ends. */
function follow(id: string, build: Build) {
  const t = polls.get(id);
  if (t) clearTimeout(t);
  polls.delete(id);
  if (build.state !== "running") return;
  polls.set(
    id,
    setTimeout(() => void readBuild(id), POLL_EVERY),
  );
}

export async function readBuild(id: string) {
  if (requests.has(id)) return;
  const request = Symbol();
  requests.set(id, request);
  try {
    const last = held.get(id)?.build;
    let build: Build;
    if (last?.state === "running") {
      const progress = await labs.progress(id);
      if (requests.get(id) !== request) return;
      // Keep the last test details visible until the new report is complete.
      build = progress.state === "running" ? { ...progress, tests: last.tests } : await labs.readBuild(id);
    } else {
      build = await labs.readBuild(id);
    }
    if (requests.get(id) !== request) return;
    hold(id, { build, error: "" });
    follow(id, build);
  } catch (e) {
    if (requests.get(id) !== request) return;
    const build = held.get(id)?.build ?? null;
    const retry = !(e instanceof ApiError) || !e.status || e.status >= 500;
    hold(id, { build: retry ? build : null, error: reason(e) });
    if (retry && build) follow(id, build);
  } finally {
    if (requests.get(id) === request) {
      requests.delete(id);
      if (refresh.delete(id)) void readBuild(id);
    }
  }
}

/** A new build supersedes any earlier poll, including an initial idle response. */
export async function startBuild(id: string, tests?: string[]) {
  if (held.get(id)?.build?.state === "running") return;
  const request = Symbol();
  requests.set(id, request);
  refresh.delete(id);
  const previous = held.get(id)?.build ?? null;
  hold(id, { build: { ...IDLE, state: "running", of: tests?.length ?? 0 }, error: "" });
  try {
    await flush(id);
    if (requests.get(id) !== request) return;
    const build = await labs.build(id, tests);
    if (requests.get(id) !== request) return;
    hold(id, { build, error: "" });
    follow(id, build);
  } catch (e) {
    if (requests.get(id) !== request) return;
    hold(id, { build: previous, error: reason(e) });
    if (e instanceof ApiError && e.status === 409) {
      requests.delete(id);
      await readBuild(id);
    }
  } finally {
    if (requests.get(id) === request) requests.delete(id);
  }
}

/** Forgets every build; for tests. */
export function resetBuilds() {
  polls.forEach((t) => clearTimeout(t));
  polls.clear();
  requests.clear();
  refresh.clear();
  held.clear();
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
  const build = h.build ?? IDLE;
  return { build, tests: byTest(build), error: h.error, running: build.state === "running" };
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
