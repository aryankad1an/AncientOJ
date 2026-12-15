/** A project's build: what the judge made of its tests, asked again while one runs. */
"use client";

import { useEffect, useSyncExternalStore } from "react";
import { reason } from "../api";
import { labs, type Build, type TestBuild } from "./api";
import { flush } from "./store";

/** How often a running build is asked about. */
export const POLL_EVERY = 600;

type Held = { build: Build | null; error: string };

const IDLE: Build = { state: "idle", step: "", done: 0, of: 0, message: null, tests: [] };
const held = new Map<string, Held>();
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
  try {
    const build = await labs.readBuild(id);
    hold(id, { build, error: "" });
    follow(id, build);
  } catch (e) {
    hold(id, { build: held.get(id)?.build ?? null, error: reason(e) });
  }
}

/** Saves what was typed, then builds every test, or only the ones named. */
export async function startBuild(id: string, tests?: string[]) {
  try {
    await flush(id);
    const build = await labs.build(id, tests);
    hold(id, { build, error: "" });
    follow(id, build);
  } catch (e) {
    hold(id, { build: held.get(id)?.build ?? null, error: reason(e) });
  }
}

/** Forgets every build; for tests. */
export function resetBuilds() {
  polls.forEach((t) => clearTimeout(t));
  polls.clear();
  held.clear();
  emit();
}

/** The project's build, its tests by id, and why the last call failed. */
export function useBuild(id: string) {
  const h = useSyncExternalStore(
    subscribe,
    () => held.get(id) ?? NONE,
    () => NONE,
  );
  useEffect(() => {
    if (!held.has(id)) void readBuild(id);
  }, [id]);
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
