/** A stand-in for `next/navigation` that really keeps an address. */
import { useSyncExternalStore } from "react";
import { vi } from "vitest";

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** Puts the browser at an address, as arriving on a page does. */
export function visit(href: string) {
  original.call(window.history, null, "", href);
  listeners.forEach((l) => l());
}

// Next watches `replaceState` too: it is how a page changes its address and nothing else
const original = window.history.replaceState;
window.history.replaceState = function (state, unused, href) {
  original.call(this, state, unused, href);
  listeners.forEach((l) => l());
};

// plain functions behind the spies, so clearing the calls between tests leaves what they do
export const router = {
  push: vi.fn<(href: string) => void>(visit),
  replace: vi.fn<(href: string, how?: object) => void>((href) => visit(href)),
  refresh: vi.fn<() => void>(() => {}),
};

export const useRouter = () => router;

/** How often the page was fetched again where it stands, as `useRefresh` does it: never with a scroll. */
export const refreshes = () =>
  router.replace.mock.calls.filter(
    ([href, how]) => (how as { scroll?: boolean } | undefined)?.scroll === false && href === location.pathname + location.search + location.hash,
  ).length;
export const usePathname = () => useSyncExternalStore(subscribe, () => window.location.pathname);

let params = new URLSearchParams();
export const useSearchParams = () =>
  useSyncExternalStore(subscribe, () => {
    const q = window.location.search;
    if (`?${params}` !== (q || "?")) params = new URLSearchParams(q);
    return params;
  });

export const redirect = (href: string): never => {
  throw new Error(`redirect ${href}`);
};
export const notFound = (): never => {
  throw new Error("not found");
};
