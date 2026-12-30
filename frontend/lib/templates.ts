/**
 * Code a member keeps in their account to start from: solutions on one shelf,
 * and on another the test scripts, validators and checkers of their Labs projects.
 */
"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { reason } from "./api";
import { graph, command } from "./graphql/client";
import { LIMITS } from "./limits";

export type Shelf = "solutions" | "labs";

/** As many as an account keeps on a shelf, across every language; the API holds the same line. */
export const MOST_TEMPLATES: Record<Shelf, number> = { solutions: LIMITS.template.most, labs: LIMITS.template.mostForLabs };

export type Template = {
  id: string;
  /** `solution`, or as Labs calls them: `generator`, `validator`, `checker` */
  kind?: string;
  /** what it is for, where they said */
  about?: string;
  language: string;
  name: string;
  source: string;
};

export const templatesApi = {
  list: (shelf: Shelf) => graph("templates", shelf === "labs" ? { labs: true } : {}),
  add: (t: Omit<Template, "id">) => graph("addTemplate", { input: t }),
  remove: (id: string) => command("removeTemplate", { id }),
};

const NONE: Template[] = [];
/** What each shelf holds, once the API has said. */
let kept: Partial<Record<Shelf, Template[]>> = {};
/** Goes up with the account, so that nothing asked for under one is shown to the next. */
let generation = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
function put(shelf: Shelf, next: Template[]) {
  kept = { ...kept, [shelf]: next };
  listeners.forEach((l) => l());
}

/** Forgets everything; for another account. */
export function resetTemplates() {
  kept = {};
  generation++;
  listeners.forEach((l) => l());
}

async function load(shelf: Shelf) {
  const before = kept[shelf], start = generation;
  const found = await templatesApi.list(shelf);
  // what was saved or deleted while it was asked for is newer
  if (start === generation && kept[shelf] === before) put(shelf, found);
}

const useShelf = (shelf: Shelf, enabled: boolean) =>
  useSyncExternalStore(subscribe, () => (enabled ? (kept[shelf] ?? null) : NONE), () => null);

/** A shelf as it is known here, asked for if it is not yet: null until then, and nothing for somebody signed out. */
export function useKept(shelf: Shelf, enabled: boolean) {
  const all = useShelf(shelf, enabled);
  useEffect(() => {
    // the list itself says what went wrong, when it is opened
    if (enabled && !kept[shelf]) load(shelf).catch(() => {});
  }, [shelf, enabled]);
  return all;
}

/** A shelf while its list is open: asked for again, since another tab may have changed it. */
export function useTemplates(shelf: Shelf, signedIn: boolean) {
  const all = useShelf(shelf, signedIn);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    load(shelf).catch((e) => live && setError(reason(e)));
    return () => {
      live = false;
    };
  }, [shelf, signedIn]);

  const add = useCallback(async (t: Omit<Template, "id">) => {
    setSaving(true);
    try {
      const made = await templatesApi.add(t);
      put(shelf, [...(kept[shelf] ?? NONE), made]);
      setError("");
      return true;
    } catch (e) {
      setError(reason(e));
      return false;
    } finally {
      setSaving(false);
    }
  }, [shelf]);

  const remove = useCallback(async (id: string) => {
    try {
      await templatesApi.remove(id);
      put(shelf, (kept[shelf] ?? NONE).filter((t) => t.id !== id));
      setError("");
    } catch (e) {
      setError(reason(e));
    }
  }, [shelf]);

  return { all, error, setError, saving, add, remove };
}
