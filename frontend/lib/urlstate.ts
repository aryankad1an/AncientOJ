/**
 * View state that belongs in the address bar. Components ask for a value and
 * set a value; the router and the query string stay here.
 */
"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function useUrlState() {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();

  /** `null` or the default value drops the key, so a clean view has a clean URL. */
  const set = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      Object.entries(patch).forEach(([k, v]) => {
        if (v === null || v === "") next.delete(k);
        else next.set(k, v);
      });
      const q = next.toString();
      // replace, not push: filtering a list should not fill the back button
      router.replace(q ? `${path}?${q}` : path, { scroll: false });
    },
    [params, path, router],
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
      const q = next.toString();
      const href = q ? `${path}?${q}` : path;
      if (shallow) window.history.replaceState(null, "", href);
      else router.replace(href, { scroll: false });
    },
    [params, path, router],
  );

  /**
   * Drops every key in one write. Two `set` calls in a handler would each build
   * on the query string as it was rendered, so the second would undo the first.
   */
  const clear = useCallback(() => router.replace(path, { scroll: false }), [path, router]);

  return { get, set, all, setAll, clear };
}
