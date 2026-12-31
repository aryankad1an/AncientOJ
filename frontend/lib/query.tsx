"use client";

/**
 * What the browser holds of what the API says, kept by TanStack Query: lists a
 * reader changes in place (pinning on the home page, say) live here, not in
 * the page the server rendered. Fetching one again then never goes through the
 * router, whose failed fetch (Safari reports one whenever a fetch is cut off)
 * it answers by loading the whole page again: a blank screen, mid-click. A
 * failed fetch here leaves what is shown as it is, and is tried again; a newer
 * one cancels an older, so the last answer shown is the latest.
 */
import { QueryClient, QueryClientProvider, isServer } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      // the server's own render of a page is fresh: no fetch straight after it. One is tried
      // even where the browser says it is offline: it would be put off without a word, and what
      // waits for it would wait for good
      queries: { staleTime: 30_000, retry: 2, networkMode: "always", refetchOnReconnect: true },
      mutations: { networkMode: "always" },
    },
  });
}

// one for the browser, kept across pages; a new one for every server render
let browser: QueryClient | undefined;
const clientHere = () => (isServer ? makeQueryClient() : (browser ??= makeQueryClient()));

/** Somebody else is at the browser: what the last member was shown is not kept for them. */
export function forgetMember() {
  browser?.removeQueries({ type: "inactive" });
  browser?.removeQueries({ queryKey: ["post-draft"] });
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(clientHere);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** A page of the home page, as the cache knows it. */
export const homeKey = (page: number) => ["home", page] as const;
export const HOME = ["home"] as const;
