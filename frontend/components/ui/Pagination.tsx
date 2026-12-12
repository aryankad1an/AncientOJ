"use client";

import { useHold } from "@/lib/hold";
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
  const { ref, hold } = useHold<HTMLElement>(page);

  const change = (p: number) => {
    if (p === page) return;
    hold();
    onPage(p);
  };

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
