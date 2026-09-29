"use client";

import { useLayoutEffect, useRef } from "react";
import { BarButton, Segmented } from "./BarButton";

/** Page picker built from the bar controls. Pins its own screen position across a page change. */
export function Pagination({
  page,
  pages,
  onPage,
}: {
  /** 1 based */
  page: number;
  pages: number;
  onPage: (p: number) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const anchor = useRef<number | null>(null);

  const change = (p: number) => {
    if (p === page) return;
    anchor.current = ref.current?.getBoundingClientRect().top ?? null;
    onPage(p);
  };

  // runs after the DOM updates but before paint, so there is no visible jump
  useLayoutEffect(() => {
    if (anchor.current === null) return;
    const now = ref.current?.getBoundingClientRect().top ?? 0;
    window.scrollBy(0, now - anchor.current);
    anchor.current = null;
  }, [page]);

  if (pages < 2) return null;

  return (
    <nav className="pager" aria-label="Pagination" ref={ref}>
      <BarButton onClick={() => change(Math.max(1, page - 1))}>← prev</BarButton>
      <Segmented
        options={Array.from({ length: pages }, (_, i) => String(i + 1))}
        value={String(page)}
        onChange={(v) => change(Number(v))}
      />
      <BarButton onClick={() => change(Math.min(pages, page + 1))}>next →</BarButton>
    </nav>
  );
}

/** Slice a list for the current page. */
export function paginate<T>(items: T[], page: number, per: number) {
  const pages = Math.max(1, Math.ceil(items.length / per));
  const safe = Math.min(Math.max(1, page), pages);
  return { pages, page: safe, slice: items.slice((safe - 1) * per, safe * per) };
}
