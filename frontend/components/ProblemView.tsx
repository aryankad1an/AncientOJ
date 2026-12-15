"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ProblemStatement } from "./ProblemStatement";
import { Workbench, type Status } from "./Workbench";
import { PageBar, SplitPane, ToggleChip, VerdictMark } from "./ui";
import type { FullProblem } from "@/lib/content";

const wide = "(min-width: 1001px)";
function watchWidth(update: () => void) {
  const query = window.matchMedia(wide);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

/** The problem page. The editor is a pane beside the statement, and can be sent away. */
export function ProblemView({ problem }: { problem: FullProblem }) {
  const desktop = useSyncExternalStore(watchWidth, () => window.matchMedia(wide).matches, () => true);
  const [choice, setChoice] = useState<boolean | null>(null);
  const statementY = useRef<number | null>(null);
  const solving = choice ?? desktop;
  const [status, setStatus] = useState<Status>({ verdict: null, busy: false });
  const short = problem.code.replace("AOJ-", "");

  /* The workbench reports on every render, and this component is its parent —
     a new object each time would loop, so only a real change is kept. */
  const onStatus = useCallback((s: Status) => {
    setStatus((prev) =>
      prev.verdict === s.verdict && prev.busy === s.busy ? prev : s,
    );
  }, []);

  const setSolving = useCallback((open: boolean) => {
    if (!desktop && open && !solving) statementY.current = window.scrollY;
    setChoice(open);
  }, [desktop, solving]);
  const reveal = useCallback(() => setSolving(true), [setSolving]);

  // Return to the paragraph the reader was on when they switched to code.
  useLayoutEffect(() => {
    if (!solving && statementY.current !== null) {
      if (!desktop) window.scrollTo(0, statementY.current);
      statementY.current = null;
    }
  }, [desktop, solving]);

  // the editor swallows nearly every key, so the shortcut lives on the page
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && solving && !e.defaultPrevented) {
        if (e.target instanceof HTMLTextAreaElement || document.querySelector(".wb .pop__panel")) return;
        setSolving(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [solving, setSolving]);

  return (
    <main className="pv">
      <PageBar
        back={{ href: "/problemset", label: "problemset" }}
        end={
          <>
            {!solving && status.busy && <span className="mono dim pv__wait">judging…</span>}
            {!solving && !status.busy && status.verdict && (
              <span className="pv__verdict">
                <VerdictMark code={status.verdict} full />
              </span>
            )}
            <ToggleChip on={solving} onChange={setSolving}>
              {solving ? (desktop ? "hide editor" : "statement") : "open editor"}
            </ToggleChip>
          </>
        }
      >
        <span className="mono dim">{short}</span>
      </PageBar>

      <SplitPane
        open={solving}
        main={<ProblemStatement problem={problem} />}
        side={
          <Workbench problem={problem} onStatus={onStatus} onFileLoaded={reveal} />
        }
      />
    </main>
  );
}
