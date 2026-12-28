/**
 * Projects, kept by the labs service. An edit shows at once and is sent once
 * typing pauses: edits made meanwhile are merged into one patch, and patches go
 * one at a time, in order, so the last one sent is what is kept. A save that
 * fails is kept and tried again with the next edit.
 */
"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ApiError, reason } from "../api";
import type { ProjectFile } from "../files";
import { mergeEdits } from "./merge";
import type { ProjectKind } from "./model";
import { labs, type Patch, type Stored, type Summary, type Upload } from "./api";

/** How long typing has to pause before an edit is sent. */
export const SAVE_AFTER = 400;

export type Loading = "loading" | "ready" | "failed";
export type SaveState = "saved" | "saving" | { failed: string; conflict?: boolean };

type Open = {
  project: Stored | null;
  /** Last accepted contents, before any unsaved edits. */
  base?: Stored;
  reading?: symbol;
  standing?: symbol;
  state: Loading;
  reason: string;
  save: SaveState;
  /** edits not sent yet */
  pending: Patch | null;
  timer: ReturnType<typeof setTimeout> | null;
  /** the save under way, which the next waits for */
  flight: Promise<void> | null;
};

type Shelf = { items: Summary[]; state: Loading; reason: string };

let shelf: Shelf = { items: [], state: "loading", reason: "" };
let shelfAsked = false;
// A response sent under a previous login must never refill the new shelf.
let generation = 0;
function checkSession(start: number) {
  if (start !== generation) throw new ApiError(401, "the signed-in account changed");
}
const open = new Map<string, Open>();
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** The test left open in each project, so that coming back to its tests finds it. */
export const openTest = new Map<string, string>();

/** Forgets everything; for tests and for signing out. */
export function resetProjects() {
  generation++;
  open.forEach((o) => o.timer && clearTimeout(o.timer));
  open.clear();
  openTest.clear();
  shelf = { items: [], state: "loading", reason: "" };
  shelfAsked = false;
  emit();
}

/* ------------------------------------------------------------------ shelf */

export async function loadShelf() {
  const start = generation;
  shelfAsked = true;
  if (shelf.state === "failed") shelf = { ...shelf, state: "loading" };
  emit();
  try {
    // Leaving a project flushes edits. The server computes section counts
    // on list reads, so wait for those saves before refreshing the shelf.
    const flights = Array.from(open.values()).flatMap((o) => o.flight ? [o.flight] : []);
    if (flights.length) await Promise.all(flights);
    if (start !== generation) return;
    const items = await labs.list();
    if (start !== generation) return;
    shelf = { items, state: "ready", reason: "" };
  } catch (e) {
    if (start !== generation) return;
    shelf = { ...shelf, state: "failed", reason: reason(e) };
  }
  emit();
}

/** Every project the member writes, the latest edited first. */
export function useProjects(enabled = true) {
  const s = useSyncExternalStore(subscribe, () => shelf, () => shelf);
  useEffect(() => {
    if (enabled && !shelfAsked) void loadShelf();
  }, [enabled]);
  return { ...s, reload: loadShelf };
}

/** The row a project shows on the shelf, kept in step with the open copy. */
function toShelf(p: Stored) {
  // one an operator is only looking at is not theirs to list
  if (p.role === "viewer") return;
  const row: Summary = {
    id: p.id,
    name: p.name,
    kind: p.kind,
    created: p.created,
    updated: p.updated,
    title: p.meta.title,
    owner: p.owner,
    role: p.role,
    done: p.done,
    of: p.of,
    published: p.published,
  };
  const at = shelf.items.findIndex((x) => x.id === p.id);
  const items = at === -1 ? [row, ...shelf.items] : shelf.items.map((x, i) => (i === at ? row : x));
  shelf = { ...shelf, items };
}

/* ---------------------------------------------------------------- project */

const blank = (): Open => ({
  project: null,
  state: "loading",
  reason: "",
  save: "saved",
  pending: null,
  timer: null,
  flight: null,
});

function entry(id: string): Open {
  let o = open.get(id);
  if (!o) {
    o = blank();
    open.set(id, o);
  }
  return o;
}

/** Replaces an entry, so a hook reading it sees a new object. */
function put(id: string, next: Partial<Open>) {
  open.set(id, { ...entry(id), ...next });
  emit();
}

export async function loadProject(id: string) {
  const reading = Symbol();
  const initial = entry(id).project;
  put(id, { reading, state: initial ? "ready" : "loading" });
  const current = () => open.get(id)?.reading === reading;
  try {
    const project = await labs.read(id);
    const now = open.get(id);
    if (!current() || !now || now.project !== initial || (initial && now.save !== "saved")) return;
    if (initial && initial.revision > project.revision) return;
    put(id, { base: project, project: { ...project, ...now.pending }, state: "ready", reason: "" });
  } catch (e) {
    const now = open.get(id);
    if (!current() || !now || now.project !== initial || (initial && now.save !== "saved")) return;
    const missing = e instanceof ApiError && e.status === 404;
    put(id, { state: "failed", reason: missing ? "No project with that id." : reason(e) });
  } finally {
    if (current()) put(id, { reading: undefined });
  }
}

/**
 * How the problem stands is also decided away from here: an operator approves it
 * on its own page, and another tab may publish it. So it is asked for again, by
 * itself: what is typed, and what a save or a publish has just changed, is newer.
 */
async function refreshStanding(id: string) {
  const standing = Symbol();
  const project = open.get(id)?.project;
  if (!project) return;
  put(id, { standing });
  const got = await labs.standing(id).catch(() => undefined);
  const now = open.get(id);
  if (got === undefined || now?.standing !== standing || now.project !== project) return;
  const was = project.published;
  if (got?.code !== was?.code || got?.approved !== was?.approved ||
      got?.withdrawn !== was?.withdrawn || got?.edited !== was?.edited) markPublished(id, got);
}

const NONE: Open = blank();

/** The project as it is saved, or nothing while an edit has still to be. */
export const savedProject = (id: string) => {
  const o = open.get(id);
  return o?.save === "saved" ? o.project : null;
};

/** The project as it is typed, where it is open; it is not asked for. */
export const useTyped = (id: string) => useSyncExternalStore(subscribe, () => open.get(id)?.project ?? null, () => null);

/** One project, open. It is asked for the first time it is wanted. */
export function useProject(id: string | null) {
  const o = useSyncExternalStore(
    subscribe,
    () => (id ? (open.get(id) ?? NONE) : NONE),
    () => NONE,
  );
  useEffect(() => {
    if (!id) return;
    const kept = open.get(id);
    if (kept?.project) void refreshStanding(id);
    else if (!kept?.reading && kept?.state !== "failed") void loadProject(id);
    const back = () => {
      if (document.visibilityState === "visible" && open.get(id)?.project) void refreshStanding(id);
    };
    document.addEventListener("visibilitychange", back);
    const save = () => {
      if (open.get(id)?.pending) void send(id, true).catch(() => {});
    };
    window.addEventListener("pagehide", save);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("pagehide", save);
      shelfAsked = false;
      if (open.get(id)?.pending) void send(id).catch(() => {});
    };
  }, [id]);
  return { project: o.project, state: o.state, reason: o.reason, reload: () => id && loadProject(id) };
}

export function useSaveState(id: string): SaveState {
  return useSyncExternalStore(
    subscribe,
    () => open.get(id)?.save ?? "saved",
    () => "saved" as SaveState,
  );
}

/** What is saved after publishing is not public until it is published in its turn. Templates never are, nor is the validator. */
const behind = (p: Stored, patch?: Patch): Stored =>
  p.published && !(patch && Object.keys(patch).every((k) => k === "templates" || k === "validator")) ? { ...p, published: { ...p.published, edited: true } } : p;

/** File edits and document patches all advance the same revision. Send them in order. */
function enqueue<T>(id: string, work: (start: number) => Promise<T>) {
  const start = generation;
  const before = entry(id).flight ?? Promise.resolve();
  const flight = before.then(() => {
    checkSession(start);
    return work(start);
  });
  const settled = flight.then(() => {}, () => {}).finally(() => {
    if (open.get(id)?.flight === settled) put(id, { flight: null });
  });
  put(id, { flight: settled });
  return flight;
}

function send(id: string, keepalive = false): Promise<void> {
  const o = entry(id);
  if (o.timer) clearTimeout(o.timer);
  return enqueue(id, async (start) => {
    const current = open.get(id);
    const patch = current?.pending;
    if (!patch || !current?.project) return;
    put(id, { pending: null, save: "saving", timer: null });
    try {
      const { revision, updated } = await labs.patch(id, current.project.revision, patch, keepalive);
      checkSession(start);
      const now = open.get(id);
      if (!now) return;
      const project = now.project && behind({ ...now.project, revision, updated }, patch);
      const base = { ...current.project, revision, updated };
      put(id, { base, project, save: now.pending ? "saving" : "saved" });
      if (project) toShelf(project);
    } catch (e) {
      // kept, under anything typed since, for the next try
      checkSession(start);
      const now = open.get(id);
      if (!now) return;
      const conflict = e instanceof ApiError && e.status === 409;
      put(id, { pending: { ...patch, ...now.pending }, save: { failed: reason(e), ...(conflict && { conflict }) } });
      throw e;
    }
  });
}

/** An edit: shown at once, sent once typing pauses. */
export function patchProject(id: string, patch: Patch) {
  const o = entry(id);
  // an operator's look at somebody else's: nothing offers this, and nothing should slip through
  if (o.project?.role === "viewer") return;
  if (o.timer) clearTimeout(o.timer);
  const timer = setTimeout(() => void send(id).catch(() => {}), SAVE_AFTER);
  put(id, {
    project: o.project && { ...o.project, ...patch },
    pending: { ...o.pending, ...patch },
    save: "saving",
    timer,
  });
}

/** Carries unsaved edits over to what the other editor saved, unless both changed the same thing. The save checks the revision again. */
export async function mergeProject(id: string) {
  await enqueue(id, async (start) => {
    const latest = await labs.read(id);
    checkSession(start);
    const now = open.get(id);
    if (!now?.base || !now.pending) return;
    if (latest.role === "viewer") throw new Error("You no longer have edit access to this project.");
    const { patch, clashes } = mergeEdits(now.base, now.pending, latest);
    if (clashes.length) {
      throw new Error(`Both editors changed ${clashes.join(", ")}. Download your copy before reloading to compare.`);
    }
    put(id, { base: latest, project: { ...latest, ...patch }, pending: patch, save: "saving" });
  });
  await flush(id);
}

/** Saves now, and says whether it worked: before a build or a publish. */
export async function flush(id: string) {
  await send(id);
}

export async function createProject(name: string, kind: ProjectKind = "problem") {
  const start = generation;
  const project = await labs.create(name, kind);
  checkSession(start);
  put(project.id, { base: project, project, state: "ready" });
  toShelf(project);
  emit();
  return project;
}

export async function duplicateProject(id: string) {
  const start = generation;
  await flush(id);
  checkSession(start);
  const copy = await labs.duplicate(id);
  checkSession(start);
  put(copy.id, { base: copy, project: copy, state: "ready" });
  toShelf(copy);
  emit();
  return copy;
}

export async function removeProject(id: string) {
  const start = generation;
  await labs.remove(id);
  checkSession(start);
  const o = open.get(id);
  if (o?.timer) clearTimeout(o.timer);
  open.delete(id);
  shelf = { ...shelf, items: shelf.items.filter((p) => p.id !== id) };
  emit();
}

/** A gap means the server has edits we haven't seen. Keep the old document
 * revision in that case so the next save still has to resolve the conflict. */
function filesChanged(id: string, next: number, change: (files: ProjectFile[]) => ProjectFile[]) {
  const p = open.get(id)?.project;
  if (!p) return;
  const revision = next === p.revision + 1 ? next : p.revision;
  const project = behind({ ...p, revision, files: change(p.files) });
  put(id, { project });
  toShelf(project);
}

export async function attachFile(id: string, file: Upload): Promise<ProjectFile | { error: string }> {
  return enqueue(id, async (start) => {
    const { revision, ...kept } = await labs.upload(id, file);
    checkSession(start);
    filesChanged(id, revision, (files) => [...files, kept]);
    return kept;
  }).catch((e) => ({ error: reason(e) }));
}

export async function detachFile(id: string, fileId: string): Promise<string | null> {
  return enqueue(id, async (start) => {
    const revision = await labs.dropFile(id, fileId);
    checkSession(start);
    filesChanged(id, revision, (files) => files.filter((f) => f.id !== fileId));
    return null;
  }).catch(reason);
}

/** What publishing changed, so the bar and the shelf show it without asking again. */
export function markPublished(id: string, published: Summary["published"]) {
  const p = entry(id).project;
  if (!p) return;
  const project = { ...p, published };
  put(id, { project });
  toShelf(project);
  emit();
}
