"use client";

import { startTransition, useOptimistic } from "react";
import { useHold } from "@/lib/hold";
import { BarButton, Segmented } from "./BarButton";
import { Sweep } from "./Sweep";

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
  // the mark moves to the page asked for at once; the list follows when it has come
  const [at, ask] = useOptimistic(page);

  const change = (p: number) => {
    if (p === at) return;
    hold();
    startTransition(() => {
      ask(p);
      onPage(p);
    });
  };

  if (pages < 2) return null;

  return (
    <nav className="pager" aria-label="Pagination" ref={ref}>
      <BarButton onClick={() => change(Math.max(1, at - 1))}>← prev</BarButton>
      <Segmented
        options={Array.from({ length: pages }, (_, i) => String(i + 1))}
        value={String(at)}
        onChange={(v) => change(Number(v))}
      />
      <BarButton onClick={() => change(Math.min(pages, at + 1))}>next →</BarButton>
      <Sweep on={at !== page} />
    </nav>
  );
}
