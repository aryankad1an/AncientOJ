"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ProblemStatement } from "./ProblemStatement";
import { Workbench, type Status } from "./Workbench";
import { FilterBar, SplitPane, ToggleChip, VerdictMark } from "./ui";
import type { FullProblem } from "@/lib/content";

/** The problem page. The editor is a pane beside the statement, and can be sent away. */
export function ProblemView({ problem }: { problem: FullProblem }) {
  const [solving, setSolving] = useState(false);
  const [status, setStatus] = useState<Status>({ verdict: null, busy: false });
  const short = problem.code.replace("AOJ-", "");

  /* The workbench reports on every render, and this component is its parent —
     a new object each time would loop, so only a real change is kept. */
  const onStatus = useCallback((s: Status) => {
    setStatus((prev) =>
      prev.verdict === s.verdict && prev.busy === s.busy ? prev : s,
    );
  }, []);

  const reveal = useCallback(() => setSolving(true), []);

  // the editor swallows nearly every key, so the shortcut lives on the page
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && solving) {
        const inEditor = (e.target as HTMLElement | null)?.tagName === "TEXTAREA";
        if (!inEditor) setSolving(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [solving]);

  return (
    <div className="pv">
      <div className="subbar">
        <FilterBar
          end={
            <>
              {status.busy && <span className="mono dim pv__wait">judging…</span>}
              {!status.busy && status.verdict && (
                <span className="pv__verdict">
                  <VerdictMark code={status.verdict} full />
                </span>
              )}
              <ToggleChip on={solving} onChange={setSolving}>
                {solving ? "hide editor" : "solve"}
              </ToggleChip>
            </>
          }
        >
          <Link className="mono dim backlink" href="/problemset">
            ← problemset
          </Link>
          <span className="mono dim">{short}</span>
          <span className="pv__esc mono dim">
            {solving ? "esc closes the editor" : "or drop a source file anywhere"}
          </span>
        </FilterBar>
      </div>

      <SplitPane
        open={solving}
        main={<ProblemStatement problem={problem} />}
        side={
          <Workbench problem={problem} onStatus={onStatus} onFileLoaded={reveal} />
        }
      />
    </div>
  );
}
