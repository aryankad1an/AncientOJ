"use client";

import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { FeedEmpty, TextButton, TextLink } from "../ui";
import { helpHref, hrefIn } from "@/lib/helplinks";
import { isPutBack, useNamedPart } from "@/lib/reading";
import { useUrlState } from "@/lib/urlstate";

/** What is asked of a help page. The box for it is in the bar and the answer is in the page, so it is kept in the address. */
export function useQuestion() {
  const { get, setAll } = useUrlState();
  const ask = useCallback((q: string) => setAll("q", q ? [q] : [], true), [setAll]);
  return { q: get("q"), ask };
}

/**
 * The part of the page a link leads to, brought into view. The question may have
 * put it away, and gives way to it.
 */
export function useSoughtPart(q: string) {
  const named = useNamedPart();
  const shown = useRef<typeof named>(null);
  // the part named on arrival, where the browser has put the page back itself
  const kept = useRef("");
  useEffect(() => {
    if (isPutBack()) kept.current = location.hash.slice(1);
  }, []);
  useEffect(() => {
    if (!named || shown.current === named) return;
    const stay = kept.current === named.id;
    kept.current = "";
    if (stay) {
      shown.current = named;
      return;
    }
    if (q) {
      const rest = new URLSearchParams(location.search);
      rest.delete("q");
      window.history.replaceState(null, "", `${location.pathname}${rest.size ? `?${rest}` : ""}#${named.id}`);
      return;
    }
    shown.current = named;
    document.getElementById(named.id)?.scrollIntoView();
  }, [named, q]);
  return named;
}

/** Where a page has no answer: the whole of it again, or the rest of the help. */
export function NoAnswer({ q, lang, onClear, children }: { q?: string; lang?: string | null; onClear: () => void; children: ReactNode }) {
  return (
    <FeedEmpty
      action={
        <>
          <TextButton onClick={onClear}>show everything</TextButton>
          {q && <TextLink href={hrefIn(`${helpHref("")}?q=${encodeURIComponent(q)}`, lang)}>search all the help</TextLink>}
        </>
      }
    >
      {children}
    </FeedEmpty>
  );
}
