"use client";

import { Fragment, startTransition, useOptimistic } from "react";
import { useHold } from "@/lib/hold";
import { BarButton, Segmented } from "./BarButton";

/** Page picker built from the bar controls. Lists normally keep the pager in view. */
export function Pagination({
  page,
  pages,
  onPage,
  keepPosition = true,
}: {
  /** 1 based */
  page: number;
  pages: number;
  onPage: (p: number) => void;
  keepPosition?: boolean;
}) {
  const { ref, hold } = useHold<HTMLElement>(page);
  // the mark moves to the page asked for at once; the list follows when it has come
  const [at, ask] = useOptimistic(page);

  const change = (p: number) => {
    if (p === at) return;
    if (keepPosition) hold();
    startTransition(() => {
      ask(p);
      onPage(p);
    });
  };

  if (pages < 2) return null;

  const shown = [...new Set([1, pages, ...Array.from({ length: 5 }, (_, i) => at + i - 2)])]
    .filter(p => p >= 1 && p <= pages).sort((a, b) => a - b);
  return (
    <nav className="pager" aria-label="Pagination" ref={ref}>
      <div className="pager__step">
        <BarButton label="← prev" disabled={at === 1 && "Already on the first page"} onClick={() => change(Math.max(1, at - 1))}>
          <span aria-hidden>←</span><span className="pager__step-label">prev</span>
        </BarButton>
      </div>
      <div className="pager__numbers">
        {pages <= 9 ? (
          <Segmented options={Array.from({ length: pages }, (_, i) => String(i + 1))}
            value={String(at)} onChange={v => change(Number(v))} />
        ) : shown.map((p, i) => (
          <Fragment key={p}>
            {i > 0 && p > shown[i - 1] + 1 && <span className="pager__gap" aria-hidden>…</span>}
            <BarButton on={p === at} pressed={p === at} onClick={() => change(p)}>{p}</BarButton>
          </Fragment>
        ))}
      </div>
      <div className="pager__step">
        <BarButton label="next →" disabled={at === pages && "Already on the last page"} onClick={() => change(Math.min(pages, at + 1))}>
          <span className="pager__step-label">next</span><span aria-hidden>→</span>
        </BarButton>
      </div>
    </nav>
  );
}
