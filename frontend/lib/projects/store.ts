/**
 * Projects, kept by the labs service. An edit shows at once and is kept in this
 * browser as it is made. It goes to the service when the setter saves, or runs
 * the tests or publishes, which work on what is saved. Saves go one at a time.
 *
 * Others may write the same project. What they save is asked after while the
 * page is open, and edits not saved yet are carried over to it. Where both
 * changed the same part, the setter picks whose to keep before anything is sent.
 */
"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ApiError, reason } from "../api";
import type { ProjectFile } from "../files";
import { draftsOf, dropDraft, hasDraft, projectDraftKey, readDraft, unfold, writeDraft, type Draft } from "./drafts";
import { changed, mergeEdits, partOf, pick, same, withPart, type Clash, type Side } from "./merge";
import type { ProjectKind } from "./model";
import { labs, type Edits, type Patch, type Stored, type Summary, type Upload } from "./api";

/** How long typing has to pause before an edit is written to the browser. */
export const KEEP_AFTER = 400;
/** How often an open project is asked after, while somebody looks at it. */
export const LOOK_EVERY = 30_000;

export type Loading = "loading" | "ready" | "failed";
export type SaveState = "saved" | "unsaved" | "saving" | { failed: string };

type Open = {
  /** as it is typed */
  project: Stored | null;
  /** as the service has it, as far as this page knows */
  base: Stored | null;
  /** the parts of `project` that are not saved */
  pending: Patch | null;
  /** parts somebody else changed too; none is sent before each is picked */
  clashes: Clash[];
  /** the browser has every edit that is not saved, or will once typing pauses */
  kept: boolean;
  save: SaveState;
  reading?: symbol;
  standing?: symbol;
  /** when the tests last ran, whoever ran them */
  built?: string | null;
  state: Loading;
  reason: string;
  timer: ReturnType<typeof setTimeout> | null;
  /** the save under way, which the next waits for */
  flight: Promise<void> | null;
};

/** A project on the shelf; `unsaved` where this browser has edits to it. */
export type OnShelf = Summary & { unsaved?: boolean };
type Shelf = { items: OnShelf[]; state: Loading; reason: string };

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

/** Forgets everything but what the browser keeps, which is from here on `handle`'s; for tests, and for signing out. */
export function resetProjects(handle?: string) {
  generation++;
  open.forEach((o, id) => o.timer && keep(id));
  draftsOf(handle);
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
    // the service counts the sections as it lists them, so a save under way goes first
    const flights = Array.from(open.values()).flatMap((o) => o.flight ? [o.flight] : []);
    if (flights.length) await Promise.all(flights);
    if (start !== generation) return;
    const items = await labs.list();
    if (start !== generation) return;
    shelf = { items: items.map((p) => ({ ...p, unsaved: hasDraft(p.id) })), state: "ready", reason: "" };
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
  const row: OnShelf = {
    unsaved: hasDraft(p.id),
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
  base: null,
  pending: null,
  clashes: [],
  kept: true,
  save: "saved",
  state: "loading",
  reason: "",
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

/* ------------------------------------------------------- somebody else's */

type Newer = { id: string; by: string | null; mine: boolean; clash: boolean };
const waiting = new Set<(e: Newer) => void>();

/** Calls `fn` once somebody's save has come in under this page: whose, and whether there are edits here on top of it. */
export function onNewer(fn: (e: Newer) => void) {
  waiting.add(fn);
  return () => {
    waiting.delete(fn);
  };
}

export const GONE = "The project was deleted, or you no longer write it.";
const isGone = (e: unknown) => e instanceof ApiError && e.status === 404;

/** Takes the project as the service has it now, with the edits made here carried over to it. */
function adopt(id: string, latest: Stored, from: Pick<Open, "base" | "pending" | "clashes"> = entry(id)) {
  const { base, pending: mine } = from;
  // an answer from before the last save
  if (base && latest.revision < base.revision) return;
  const { patch, clashes } = mine ? mergeEdits(base ?? latest, mine, latest) : { patch: {}, clashes: [] };
  const project = { ...latest, ...patch };
  const pending = changed(latest, patch);
  // one still to be picked, or picked and not saved, stands beside what is new
  const older = from.clashes.filter((c) => !clashes.some((n) => alike(n, c)));
  const all = [...older, ...clashes];
  put(id, {
    base: latest, project, pending, clashes: all, state: "ready", reason: "", save: pending || all.length ? "unsaved" : "saved",
  });
  keep(id);
  if (base && latest.revision > base.revision)
    waiting.forEach((fn) => fn({ id, by: latest.savedBy ?? null, mine: !!pending, clash: clashes.length > 0 }));
}

/** Reads the project again, under whatever has been typed. */
async function reread(id: string, start: number) {
  const latest = await labs.read(id);
  checkSession(start);
  const now = open.get(id);
  if (!now) return;
  if (latest.role === "viewer" && now.pending) throw new Error("You no longer have edit access to this project.");
  adopt(id, latest);
}

/** Brings the page up to what others have saved. */
export const sync = (id: string) => enqueue(id, (start) => reread(id, start));

export async function loadProject(id: string) {
  if (open.get(id)?.project) return sync(id).catch(() => {});
  const reading = Symbol();
  put(id, { reading, state: "loading" });
  const waits = () => open.get(id)?.reading === reading && !open.get(id)?.project;
  try {
    const project = await labs.read(id);
    if (!waits()) return;
    const typed = entry(id);
    const draft = !typed.pending && project.role !== "viewer" && readDraft(id);
    adopt(id, project, draft ? { ...unfold(draft, project), clashes: draft.clashes } : typed);
  } catch (e) {
    if (waits()) put(id, { state: "failed", reason: isGone(e) ? "No project with that id." : reason(e) });
  } finally {
    if (open.get(id)?.reading === reading) put(id, { reading: undefined });
  }
}

/**
 * What happens to a project away from here: a co-author saves it or runs its
 * tests, an operator approves its problem, another tab publishes it. This asks
 * after all of it at once, and reads the project again only where that changed.
 */
export async function look(id: string) {
  const before = open.get(id)?.project;
  if (!before) return;
  const standing = Symbol();
  put(id, { standing });
  const got = await labs.standing(id).catch((e) => (isGone(e) ? null : undefined));
  const now = open.get(id);
  // a save, a publish or another look since then knows better
  if (got === undefined || !now?.project || !now.base || now.standing !== standing || now.flight ||
      now.base.revision !== before.revision || now.project.published !== before.published) return;
  if (!got) return put(id, { save: { failed: GONE } });
  if (got.built !== now.built) put(id, { built: got.built });
  if (got.revision > now.base.revision) return sync(id).catch(() => {});
  if (!same(got.published, before.published)) markPublished(id, got.published);
}

/* ---------------------------------------------------------------- drafts */

const alike = (a: Clash, b: Clash) => a.key === b.key && a.at === b.at;

/** Writes what is not saved to the browser, or drops what it had once nothing is. */
function keep(id: string) {
  const o = open.get(id);
  if (!o) return;
  if (o.timer) clearTimeout(o.timer);
  if (!o.base) return put(id, { timer: null });
  const pending = o.pending && changed(o.base, o.pending);
  const none = !pending && !o.clashes.length;
  if (none) dropDraft(id);
  const kept = none || writeDraft(id, o.base, pending ?? {}, o.clashes);
  // an edit undone is no edit, unless it is on its way already
  put(id, { timer: null, kept, pending, save: none && o.save !== "saving" ? "saved" : o.save });
}

/** The project without the edits that are not saved. */
const without = (o: Open): Stored => ({ ...o.project!, ...pick(o.base!, Object.keys(o.pending ?? {})) });

/** Another tab of the same account typed, saved or discarded: this one follows, so the two are never apart. */
function follow(id: string) {
  const o = open.get(id);
  if (!o?.project || !o.base || o.project.role === "viewer") return;
  const draft = readDraft(id);
  if (draft && draft.revision === o.base.revision) {
    const { pending } = unfold(draft, o.base);
    if (o.timer) clearTimeout(o.timer);
    put(id, { project: { ...without(o), ...pending }, pending, clashes: draft.clashes, kept: true, save: "unsaved", timer: null });
  } else if (draft || (o.pending && o.kept)) void refollow(id, draft).catch(() => {});
}

/** The same, where the other tab has a version this one has yet to read. */
const refollow = (id: string, draft: Draft | null) =>
  enqueue(id, async (start) => {
    const latest = await labs.read(id);
    checkSession(start);
    const base = open.get(id)?.base;
    if (base) adopt(id, latest, draft ? { ...unfold(draft, latest), clashes: draft.clashes } : { base, pending: null, clashes: [] });
  });

/** Goes back to what is saved. */
export function discard(id: string) {
  const o = open.get(id);
  if (!o?.project || !o.base) return;
  put(id, { project: without(o), pending: null, clashes: [], save: "saved" });
  keep(id);
}

/** Shows one side's version of a part both changed, and keeps the other's to go back to. */
export function choose(id: string, clash: Clash, side: Side) {
  const o = open.get(id);
  const was = o?.clashes.find((c) => alike(c, clash));
  if (!o?.project || !was) return;
  const shown = was.pick ?? "mine";
  // with what was typed into it since
  const now: Clash = { ...was, [shown]: partOf(o.project, was), pick: side };
  put(id, { clashes: o.clashes.map((c) => (c === was ? now : c)) });
  patchProject(id, side === shown ? {} : withPart(o.project, was, now[side]));
}

/* ------------------------------------------------------------------ hooks */

const NONE: Open = blank();

/** The project as it is saved, as far as this page knows; edits not saved yet are not in it. */
export const savedProject = (id: string) => open.get(id)?.base ?? null;

/** The project as it is typed, where it is open; it is not asked for. */
export const useTyped = (id: string) => useSyncExternalStore(subscribe, () => open.get(id)?.project ?? null, () => null);

const useOpen = (id: string | null) =>
  useSyncExternalStore(
    subscribe,
    () => (id ? (open.get(id) ?? NONE) : NONE),
    () => NONE,
  );

/** One project, open. It is asked for the first time it is wanted. */
export function useProject(id: string | null) {
  const o = useOpen(id);
  useEffect(() => {
    if (!id) return;
    const kept = open.get(id);
    if (kept?.project) void look(id);
    else if (!kept?.reading && kept?.state !== "failed") void loadProject(id);
    const back = () => {
      if (document.visibilityState === "visible") void look(id);
    };
    const hold = () => {
      if (open.get(id)?.timer) keep(id);
    };
    const leave = (e: BeforeUnloadEvent) => {
      hold();
      const now = open.get(id);
      if (now?.pending && !now.kept) e.preventDefault();
    };
    const elsewhere = (e: StorageEvent) => {
      if (e.key === projectDraftKey(id)) follow(id);
    };
    const beat = setInterval(back, LOOK_EVERY);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("pagehide", hold);
    window.addEventListener("beforeunload", leave);
    window.addEventListener("storage", elsewhere);
    return () => {
      clearInterval(beat);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("pagehide", hold);
      window.removeEventListener("beforeunload", leave);
      window.removeEventListener("storage", elsewhere);
      hold();
      shelfAsked = false;
    };
  }, [id]);
  return { project: o.project, state: o.state, reason: o.reason, reload: () => id && loadProject(id) };
}

/** Where the edits to an open project are: saved, only in this browser, or not even there. */
export function useSaving(id: string) {
  const { save, kept, clashes, built } = useOpen(id);
  return { save, kept, clashes, built };
}

/* ----------------------------------------------------------------- saving */

/** What is saved after publishing is not public until it is published in its turn. The validator never is. */
const behind = (p: Stored, patch?: Patch): Stored =>
  p.published && !(patch && Object.keys(patch).every((k) => k === "validator")) ? { ...p, published: { ...p.published, edited: true } } : p;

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

/** An edit: shown at once, and written to the browser once typing pauses. */
export function patchProject(id: string, patch: Patch) {
  const o = entry(id);
  // an operator's look at somebody else's: nothing offers this, and nothing should slip through
  if (o.project?.role === "viewer") return;
  if (o.timer) clearTimeout(o.timer);
  put(id, {
    project: o.project && { ...o.project, ...patch },
    pending: { ...o.pending, ...patch },
    save: o.save === "saving" ? "saving" : "unsaved",
    timer: setTimeout(() => keep(id), KEEP_AFTER),
  });
}

/** Both changed a part, and the setter has yet to say whose stays. */
class Unpicked extends Error {
  constructor(clashes: Clash[]) {
    super(`Pick whose ${clashes.map((c) => c.what).join(", ")} to keep first.`);
  }
}

/** Sends one patch: everything not saved as it is now. What is typed meanwhile stays to be saved. */
async function push(id: string, start: number) {
  const o = open.get(id);
  if (!o?.project || !o.base) return;
  const unpicked = o.clashes.filter((c) => !c.pick);
  if (unpicked.length) throw new Unpicked(unpicked);
  const patch = o.pending && changed(o.base, o.pending);
  if (!patch) {
    // every part both changed was picked as it is saved
    put(id, { pending: null, clashes: [], save: "saved" });
    return keep(id);
  }
  put(id, { save: "saving" });
  const edits: Edits = { ...patch };
  // the handles on an older page may not be anybody's by now
  if (patch.meta && same(patch.meta.coauthors, o.base.meta.coauthors)) edits.meta = { ...patch.meta, coauthors: undefined };
  const { revision, updated } = await labs.patch(id, o.base.revision, edits);
  checkSession(start);
  const now = open.get(id);
  if (!now?.project) return;
  const base = behind({ ...o.project, revision, updated }, patch);
  const project = behind({ ...now.project, revision, updated }, patch);
  const pending = changed(base, pick(project, Object.keys({ ...patch, ...now.pending })));
  put(id, { base, project, pending, clashes: [], save: pending ? "unsaved" : "saved" });
  keep(id);
  toShelf(base);
}

/**
 * Saves now, on top of whatever others have saved since. It throws where it
 * could not, and where both changed the same part, which is the setter's to pick.
 */
export async function flush(id: string) {
  await enqueue(id, async (start) => {
    for (let tries = 1; ; tries++) {
      try {
        return await push(id, start);
      } catch (e) {
        checkSession(start);
        if (e instanceof Unpicked) throw e;
        try {
          if (!(e instanceof ApiError) || e.status !== 409 || tries === 3) throw e;
          await reread(id, start);
        } catch (e) {
          checkSession(start);
          const failed = isGone(e) ? GONE : reason(e);
          put(id, { save: { failed } });
          throw isGone(e) ? new Error(failed) : e;
        }
      }
    }
  });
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
  // edits this browser kept from another visit are part of what is copied
  if (hasDraft(id)) await loadProject(id);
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
  dropDraft(id);
  shelf = { ...shelf, items: shelf.items.filter((p) => p.id !== id) };
  emit();
}

/** A gap in the revisions means somebody else saved too: the page keeps the one it knows, and reads the rest. */
function filesChanged(id: string, next: number, change: (files: ProjectFile[]) => ProjectFile[]) {
  const o = open.get(id);
  if (!o?.project || !o.base) return;
  const seen = next === o.base.revision + 1;
  const now = { revision: seen ? next : o.base.revision, files: change(o.base.files) };
  const base = behind({ ...o.base, ...now });
  put(id, { base, project: behind({ ...o.project, ...now }) });
  // what the browser keeps is on top of the new revision too
  if (o.pending) keep(id);
  toShelf(base);
  if (!seen) void sync(id).catch(() => {});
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
  const o = open.get(id);
  if (!o?.project || !o.base) return;
  const base = { ...o.base, published };
  put(id, { base, project: { ...o.project, published } });
  toShelf(base);
  emit();
}
