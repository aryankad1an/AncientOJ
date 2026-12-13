"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";

/**
 * Fetches the page again where it stands, after something on it changed on
 * the server. Use this, never the router's own refresh, on a page that stays put.
 *
 * Opening an entry changes the address without the router (`?read=…`, see
 * `useUrlState`). A refresh then finds search params it did not render, takes
 * them for a search-param navigation, and scrolls to the top. Replacing the
 * address with itself, with scrolling turned off, fetches the same page and
 * leaves the reader where they were.
 */
export function useRefresh() {
  const router = useRouter();
  return useCallback(() => {
    const { pathname, search, hash } = window.location;
    router.replace(pathname + search + hash, { scroll: false });
  }, [router]);
}

/**
 * Loads the whole page again, and opens it at its top. A browser puts a
 * reloaded page back where it was scrolled to when it went, so it goes from
 * the top.
 */
export const wholePage = {
  reloadFromTop() {
    window.scrollTo(0, 0);
    window.location.reload();
  },
};
