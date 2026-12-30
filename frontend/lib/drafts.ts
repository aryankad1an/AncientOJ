"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Where an unsent solution lives between visits. Every access is guarded: a
 * private window, disabled storage or a full quota all throw.
 */

/** One draft per problem per language, so switching either never loses work. */
export const draftKey = (code: string, lang: string) => `aoj:draft:${code}:${lang}`;

/** The language last chosen, remembered across problems. */
export const LANG_KEY = "aoj:lang";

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

/** Moves every key that starts with `from` to start with `to`. */
export function renameStored(from: string, to: string) {
  try {
    for (const key of Object.keys(window.localStorage).filter((k) => k.startsWith(from))) {
      window.localStorage.setItem(to + key.slice(from.length), window.localStorage.getItem(key)!);
      window.localStorage.removeItem(key);
    }
  } catch {
    /* storage refused: there is nothing to move, or no room to */
  }
}

/** Another tab may change the remembered language; this keeps them agreed. */
export function subscribeStored(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/** True once the browser has taken over: whether what is shown is the stored value yet. */
const noSubscribe = () => () => {};

export const useHydrated = () =>
  useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );

/* ------------------------------------------------------------ form drafts */

type Entry = { value: unknown; saved: boolean; listeners: Set<() => void> };

/**
 * One store per key, module-level so a snapshot keeps its identity between
 * renders — `useSyncExternalStore` compares by identity and would loop on a
 * fresh object each read. Server rendering answers with `empty`.
 */
const entries = new Map<string, Entry>();

function slot(key: string): Entry {
  let entry = entries.get(key);
  if (!entry) {
    entry = { value: null, saved: false, listeners: new Set() };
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

/**
 * Makes the store if nothing has read it yet. A hydrating page subscribes
 * before it ever reads (it renders the server's `empty`), and a listener
 * dropped then would leave the box deaf to every change after.
 */
function listen(key: string, fn: () => void) {
  const entry = slot(key);
  entry.listeners.add(fn);
  return () => {
    entry.listeners.delete(fn);
  };
}

function commit<T extends object>(key: string, empty: T, next: T) {
  const entry = entryFor(key, empty);
  entry.value = next;
  entry.saved = writeStored(key, JSON.stringify(next));
  entry.listeners.forEach((l) => l());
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
