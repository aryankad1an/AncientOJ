"use client";

import { useCallback, useSyncExternalStore } from "react";
import { listeners, never } from "./listeners";

/**
 * Where what is not sent yet lives between visits, each account's apart from
 * every other's. Every access is guarded: a private window, disabled storage or
 * a full quota all throw.
 */

export function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** True when the value was kept. A picture that cannot be stored has to be reported. */
export function writeStored(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Forgets a key outright, so a sent draft leaves nothing behind in storage. */
export function removeStored(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* storage refused; the empty value in memory is what is read back */
  }
}

const storedKeys = () => {
  try {
    return Object.keys(window.localStorage);
  } catch {
    return [];
  }
};

/** Moves one value, over what was there. It stays where it was when there is no room for it. */
function moveStored(from: string, to: string) {
  const value = readStored(from);
  if (value === null || !writeStored(to, value)) return;
  removeStored(from);
  // a form that has read either already reads it again
  reread(from);
  reread(to);
}

/** Moves every key that starts with `from` to start with `to`. */
export function renameStored(from: string, to: string) {
  if (from === to) return;
  for (const key of storedKeys()) if (key.startsWith(from)) moveStored(key, to + key.slice(from.length));
}

/* ----------------------------------------------------------------- whose */

/** Whose this browser is: whoever signed in last, until they sign out. */
const WHO_KEY = "aoj:who";
/** What is kept for each account; the same names straight after `aoj:` are a visitor's. */
const KEPT = ["draft:", "lang", "comment:", "reply:", "labs:code:", "post-draft"];
const ofAccount = (handle: string) => `aoj:of:${handle}:`;

let who: string | undefined;
const whose = listeners();
const leaving = listeners();

/**
 * The account that what is written here is kept for; empty for a visitor. A
 * session that ran out, or an API that has not answered yet, does not change
 * it: only signing out does, or somebody else signing in.
 */
const owner = () => (who ??= readStored(WHO_KEY) ?? "");
export const useOwner = () => useSyncExternalStore(whose.on, owner, () => "");

/** The name in storage of something kept for `handle`, or for whoever this browser is now. */
export const ownKey = (name: string, handle = owner()) => (handle ? ofAccount(handle) : "aoj:") + name;

/** One draft per problem per language, so switching either never loses work. */
export const draftKey = (code: string, lang: string) => ownKey(`draft:${code}:${lang}`);
/** The language last chosen, remembered across problems. */
export const langKey = () => ownKey("lang");

/** Calls `flush` before this browser becomes somebody else's: what waits to be written is still the last one's. */
export const beforeOwner = leaving.on;

function become(handle: string | undefined) {
  leaving.tell();
  who = handle;
}

/** `handle` has signed in. What they wrote as a visitor, to submit it now, say, comes along. */
export function claimDrafts(handle: string) {
  become(handle);
  writeStored(WHO_KEY, handle);
  for (const key of storedKeys()) {
    const name = key.slice("aoj:".length);
    if (!key.startsWith("aoj:") || !KEPT.some((k) => (/\W$/.test(k) ? name.startsWith(k) : name === k))) continue;
    // an emptied box is no reason to lose what the account has
    if (["", '{"text":""}'].includes(readStored(key)?.trim() ?? "")) removeStored(key);
    else moveStored(key, ownKey(name));
  }
  whose.tell();
}

/** Nobody is signed in: what is written is still kept for whoever was, unless they signed out, here or in another tab. */
export function askOwner() {
  become(undefined);
  whose.tell();
}

/** They signed out: what is theirs stays, out of sight until they are back. */
export function releaseDrafts() {
  leaving.tell();
  removeStored(WHO_KEY);
}

/** An account that changes its handle keeps what is kept for it. */
export const renameOwner = (from: string, to: string) => renameStored(ofAccount(from), ofAccount(to));

/** Another tab may change the remembered language; this keeps them agreed. */
export function subscribeStored(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/** True once the browser has taken over: whether what is shown is the stored value yet. */
export const useHydrated = () => useSyncExternalStore(never, () => true, () => false);

/* ------------------------------------------------------------ form drafts */

type Entry = { value: unknown; saved: boolean } & ReturnType<typeof listeners<void>>;

/**
 * One store per key, module-level so a snapshot keeps its identity between
 * renders — `useSyncExternalStore` compares by identity and would loop on a
 * fresh object each read. Server rendering answers with `empty`.
 */
const entries = new Map<string, Entry>();

function slot(key: string): Entry {
  let entry = entries.get(key);
  if (!entry) {
    entry = { value: null, saved: false, ...listeners() };
    entries.set(key, entry);
  }
  return entry;
}

function entryFor<T extends object>(key: string, empty: T): Entry {
  const entry = slot(key);
  if (entry.value === null) {
    const raw = readStored(key);
    let value = empty;
    if (raw) {
      try {
        entry.saved = true;
        value = { ...empty, ...(JSON.parse(raw) as Partial<T>) };
      } catch {
        /* a half-written or hand-edited value is not worth an error */
      }
    }
    entry.value = value;
  }
  return entry;
}

/** Forgets what was read of `key`, for whoever shows it to read it again. */
function reread(key: string) {
  const entry = entries.get(key);
  if (!entry) return;
  entry.value = null;
  entry.saved = false;
  entry.tell();
}

/**
 * Makes the store if nothing has read it yet. A hydrating page subscribes
 * before it ever reads (it renders the server's `empty`), and a listener
 * dropped then would leave the box deaf to every change after.
 */
const listen = (key: string, fn: () => void) => slot(key).on(fn);

function commit<T extends object>(key: string, empty: T, next: T) {
  const entry = entryFor(key, empty);
  entry.value = next;
  entry.saved = writeStored(key, JSON.stringify(next));
  entry.tell();
}

/** A form whose contents survive a reload. The component never touches storage. */
export function useDraft<T extends object>(key: string, empty: T) {
  const subscribe = useCallback((fn: () => void) => listen(key, fn), [key]);

  const value = useSyncExternalStore(
    subscribe,
    () => entryFor(key, empty).value as T,
    () => empty,
  );

  const patch = useCallback(
    (p: Partial<T>) => commit(key, empty, { ...(entryFor(key, empty).value as T), ...p }),
    [key, empty],
  );

  /** Back to empty, and the stored copy is dropped rather than overwritten with nothing. */
  const reset = useCallback(() => {
    commit(key, empty, empty);
    removeStored(key);
  }, [key, empty]);

  const saved = useSyncExternalStore(subscribe, () => entryFor(key, empty).saved, () => false);

  const clearSubmitted = () => {
    if (entryFor(key, empty).value !== value) return false;
    reset();
    return true;
  };
  return { value, patch, reset, saved, clearSubmitted, ready: useHydrated() };
}

/* ------------------------------------------------------ what a box says */

/** Where a draft is: being sent, kept, or refused. `idle` is nothing to say. */
export type DraftStatus = "idle" | "saving" | "saved" | "failed";

/** What a writing box says of its draft: only that it is being kept, or is kept. */
export const DRAFT_SAYS: Record<DraftStatus, string | null> = {
  idle: null,
  saving: "saving draft…",
  saved: "draft saved",
  failed: "draft not saved",
};

/** Why a box cannot be sent yet: each field still empty, by name — "title missing · body missing". */
export const missingNote = (fields: Record<string, string>) =>
  Object.entries(fields)
    .filter(([, v]) => v.trim() === "")
    .map(([name]) => `${name} missing`)
    .join(" · ");
