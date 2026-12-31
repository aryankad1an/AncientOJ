"use client";

import { useLayoutEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { ProblemSubmissions, submitProgress } from "./JudgeResults";
import { SignInToJudge } from "./RunPanel";
import { CollapseButton, Resizer, clampPct, spot } from "./ui";
import type { FullProblem } from "@/lib/content";
import type { Runner } from "@/lib/runner";

const clamp = (height: number) => clampPct(height, 24, 85);

/** The foot of the problem page: the member's submissions to it. Runs stay beside the code. */
export function ResultsSheet({ open, onHeight, onClose, onOpen, judge, signedIn, reveal, problem }: {
  open: boolean;
  onHeight: Dispatch<SetStateAction<number>>;
  onClose: () => void;
  onOpen: () => void;
  judge: Runner;
  signedIn: boolean | undefined;
  /** goes up each time the current submission is asked for, to bring it back on screen */
  reveal: number;
  problem: FullProblem;
}) {
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [reveal]);
  const move = (y: number) => {
    const parent = box.current?.parentElement;
    const rect = parent?.getBoundingClientRect();
    if (rect?.height) onHeight(clamp(100 * (rect.bottom - y) / rect.height));
  };
  return (
    <div className="results-dock">
      <button type="button" className="wb__status" aria-expanded={false} hidden={open}
        onClick={() => {
          onOpen();
          requestAnimationFrame(() => body.current?.focus({ preventScroll: true }));
        }}>
        <span className="mono" {...spot("results")}>Results</span>
        <span className="res__meta">{submitProgress(judge)}</span>
        <span className="wb__status-end" aria-hidden>▴</span>
      </button>
      <div className="sheet" ref={box} hidden={!open} role="region" aria-label="Results"
        onKeyDown={e => {
          if (e.key === "Escape" && !e.defaultPrevented) {
            e.preventDefault();
            onClose();
          }
        }}>
        <Resizer axis="y" label="Resize results" onMove={move}
          onNudge={step => onHeight(h => clamp(h - step * 4))} onReset={() => onHeight(48)} />
        <div className="sheet__head">
          <span className="mono">Submissions</span>
          <span className="sheet__context">{problem.title}</span>
          <CollapseButton open onToggle={onClose} label="results" />
        </div>
        <div ref={body} className="res__body subs" tabIndex={-1}>
          {signedIn ? <ProblemSubmissions judge={judge} visible={open} /> : <SignInToJudge problem={problem} known={signedIn === false} />}
        </div>
      </div>
    </div>
  );
}
