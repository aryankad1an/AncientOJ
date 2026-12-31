/**
 * View state that belongs in the address bar. Components ask for a value and
 * set a value; the router and the query string stay here.
 */
"use client";

import { startTransition, useCallback, useOptimistic } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** `path` with a query string, where there is one. */
function at(path: string, query: URLSearchParams) {
  const q = query.toString();
  return q ? `${path}?${q}` : path;
}

export function useUrlState() {
  const router = useRouter();
  const path = usePathname();
  /* what was asked for, until the page for it has come: a switch moves when it
     is pressed, not when the server has answered */
  const [params, ask] = useOptimistic<URLSearchParams>(useSearchParams());

  const go = useCallback(
    (next: URLSearchParams) =>
      startTransition(() => {
        ask(next);
        // replace, not push: filtering a list should not fill the back button
        router.replace(at(path, next), { scroll: false });
      }),
    [ask, path, router],
  );

  /** `null` or the default value drops the key, so a clean view has a clean URL. */
  const set = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      Object.entries(patch).forEach(([k, v]) => {
        if (v === null || v === "") next.delete(k);
        else next.set(k, v);
      });
      go(next);
    },
    [params, go],
  );

  const get = useCallback((key: string, fallback = "") => params.get(key) ?? fallback, [params]);

  /** A repeated key, e.g. `?tag=dp&tag=greedy`. */
  const all = useCallback((key: string) => params.getAll(key), [params]);

  /**
   * `shallow` changes the address and nothing else: for state the page already
   * has in hand, where the router would go and ask the server for it again.
   */
  const setAll = useCallback(
    (key: string, values: string[], shallow = false) => {
      const next = new URLSearchParams(params.toString());
      next.delete(key);
      values.forEach((v) => next.append(key, v));
      if (!shallow) return go(next);
      window.history.replaceState(null, "", at(path, next));
    },
    [params, path, go],
  );

  /**
   * Drops every key in one write. Two `set` calls in a handler would each build
   * on the query string as it was rendered, so the second would undo the first.
   */
  const clear = useCallback(() => go(new URLSearchParams()), [go]);

  return { get, set, all, setAll, clear };
}
