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
import type { ProjectKind } from "./model";
import { labs, type Patch, type Stored, type Summary, type Upload } from "./api";

/** How long typing has to pause before an edit is sent. */
export const SAVE_AFTER = 400;

export type Loading = "loading" | "ready" | "failed";
export type SaveState = "saved" | "saving" | { failed: string };

type Open = {
  project: Stored | null;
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

/** The tests left open in each project's list, so coming back to it finds them as they were. */
export const openTests = new Map<string, ReadonlySet<string>>();

/** Forgets everything; for tests and for signing out. */
export function resetProjects() {
  generation++;
  open.forEach((o) => o.timer && clearTimeout(o.timer));
  open.clear();
  openTests.clear();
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
  const start = generation;
  put(id, { state: entry(id).project ? "ready" : "loading" });
  try {
    const project = await labs.read(id);
    if (start !== generation || !open.has(id)) return;
    // edits typed while it loaded stay on top of what came back
    const pending = entry(id).pending;
    put(id, { project: pending ? { ...project, ...pending } : project, state: "ready", reason: "" });
  } catch (e) {
    if (start !== generation || !open.has(id)) return;
    const missing = e instanceof ApiError && e.status === 404;
    put(id, { state: "failed", reason: missing ? "No project with that id." : reason(e) });
  }
}

/**
 * How the problem stands is also decided away from here: an operator approves it
 * on its own page, and another tab may publish it. So it is asked for again, by
 * itself: what is typed, and what a save or a publish has just changed, is newer.
 */
async function refreshStanding(id: string) {
  const start = generation;
  const was = open.get(id)?.project?.published;
  const got = await labs.read(id).catch(() => null);
  const now = open.get(id)?.project;
  if (!got || !now || start !== generation || now.published !== was) return;
  if (JSON.stringify(got.published) !== JSON.stringify(was)) markPublished(id, got.published);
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
    if (kept?.project?.published) void refreshStanding(id);
    else if (!kept?.project && kept?.state !== "failed") void loadProject(id);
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

/** What is saved after publishing is not public until it is published in its turn. Templates never are. */
const behind = (p: Stored, patch?: Patch): Stored =>
  p.published && !(patch && Object.keys(patch).every((k) => k === "templates")) ? { ...p, published: { ...p.published, edited: true } } : p;

/** Sends what is pending, after whatever save is under way. */
function send(id: string, keepalive = false): Promise<void> {
  const start = generation;
  const o = entry(id);
  if (o.timer) clearTimeout(o.timer);
  // a failed save before this one does not stop this one
  const before = (o.flight ?? Promise.resolve()).catch(() => {});
  const flight = before.then(async () => {
    checkSession(start);
    const patch = open.get(id)?.pending;
    if (!patch) return;
    put(id, { pending: null, save: "saving", timer: null });
    try {
      const { revision, updated } = await labs.patch(id, patch, keepalive);
      checkSession(start);
      const now = open.get(id);
      if (!now) return;
      const project = now.project && behind({ ...now.project, revision, updated }, patch);
      put(id, { project, save: now.pending ? "saving" : "saved" });
      if (project) toShelf(project);
    } catch (e) {
      // kept, under anything typed since, for the next try
      checkSession(start);
      const now = open.get(id);
      if (!now) return;
      put(id, { pending: { ...patch, ...now.pending }, save: { failed: reason(e) } });
      throw e;
    }
  });
  // the next save waits on this one, failed or not; the caller hears of a failure through `flight`
  const settled: Promise<void> = flight.catch(() => {}).finally(() => {
    if (open.get(id)?.flight === settled) put(id, { flight: null });
  });
  put(id, { flight: settled, timer: null });
  return flight;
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

/** Saves now, and says whether it worked: before a build or a publish. */
export async function flush(id: string) {
  await send(id);
}

export async function createProject(name: string, kind: ProjectKind = "problem") {
  const start = generation;
  const project = await labs.create(name, kind);
  checkSession(start);
  put(project.id, { project, state: "ready" });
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
  put(copy.id, { project: copy, state: "ready" });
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

/** Keeps a picture with the project and answers it as kept, its name included, or says why it could not. */
export async function attachFile(id: string, file: Upload): Promise<ProjectFile | { error: string }> {
  try {
    const start = generation;
    const kept = await labs.upload(id, file);
    checkSession(start);
    const p = entry(id).project;
    if (p) put(id, { project: behind({ ...p, files: [...p.files, kept] }) });
    return kept;
  } catch (e) {
    return { error: reason(e) };
  }
}

export async function detachFile(id: string, fileId: string): Promise<string | null> {
  try {
    const start = generation;
    await labs.dropFile(id, fileId);
    checkSession(start);
    const p = entry(id).project;
    if (p) put(id, { project: behind({ ...p, files: p.files.filter((f) => f.id !== fileId) }) });
    return null;
  } catch (e) {
    return reason(e);
  }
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
