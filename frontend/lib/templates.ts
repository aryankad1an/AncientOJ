/** Code a member keeps in their account to start solutions from. */
"use client";

import { useCallback, useEffect, useState } from "react";
import { reason } from "./api";
import { graph, command } from "./graphql/client";
import { LIMITS } from "./limits";

/** As many as an account keeps, across every language; the API holds the same line. */
export const MOST_TEMPLATES = LIMITS.template.most;

export type Template = { id: string; language: string; name: string; source: string };

export const templatesApi = {
  list: () => graph("templates", {}),
  add: (t: Omit<Template, "id">) => graph("addTemplate", { input: t }),
  remove: (id: string) => command("removeTemplate", { id }),
};

/**
 * The account's templates while the list is open. `all` is null until the API
 * answers; somebody signed out keeps none, and is not asked about.
 */
export function useTemplates(signedIn: boolean) {
  const [all, setAll] = useState<Template[] | null>(signedIn ? null : []);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    templatesApi.list().then(
      (found) => live && setAll(found),
      (e) => live && setError(reason(e)),
    );
    return () => {
      live = false;
    };
  }, [signedIn]);

  const add = useCallback(async (t: Omit<Template, "id">) => {
    try {
      const made = await templatesApi.add(t);
      setAll((now) => [...(now ?? []), made]);
      setError("");
      return true;
    } catch (e) {
      setError(reason(e));
      return false;
    }
  }, []);

  const remove = useCallback(async (id: string) => {
    try {
      await templatesApi.remove(id);
      setAll((now) => now?.filter((t) => t.id !== id) ?? null);
      setError("");
    } catch (e) {
      setError(reason(e));
    }
  }, []);

  return { all, error, setError, add, remove };
}
