"use client";

import { useLayoutEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { ProblemSubmissions, submitStatus } from "./JudgeResults";
import { SignInToJudge } from "./RunPanel";
import { CollapseButton, Resizer, clampPct, spot } from "./ui";
import type { FullProblem } from "@/lib/content";
import type { Runner } from "@/lib/runner";

const MAX = 85;
const clamp = (height: number) => clampPct(height, 24, MAX);

/** The foot of the problem page: the member's submissions to it. Runs stay beside the code. */
export function ResultsSheet({ open, height, onHeight, onClose, onOpen, judge, signedIn, reveal, problem }: {
  open: boolean;
  height: number;
  onHeight: Dispatch<SetStateAction<number>>;
  onClose: () => void;
  onOpen: () => void;
  judge: Runner;
  signedIn: boolean;
  /** goes up each time the current submission is asked for, to bring it back on screen */
  reveal: number;
  problem: FullProblem;
}) {
  const box = useRef<HTMLDivElement>(null);
  const previous = useRef(48);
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
      <button type="button" className="wb__status" aria-expanded={false} hidden={open} {...spot("results")}
        onClick={() => {
          onOpen();
          requestAnimationFrame(() => body.current?.focus({ preventScroll: true }));
        }}>
        <span className="mono">Results</span>
        <span className="res__meta">{submitStatus(judge)}</span>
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
          <button className="sheet__x sheet__size" type="button"
            aria-label={height === MAX ? "Restore results" : "Expand results"}
            onClick={() => {
              if (height !== MAX) previous.current = height;
              onHeight(height === MAX ? previous.current : MAX);
            }}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden>
              <path d={height === MAX ? "M1 6h5V1m4 14v-5h5" : "M2 7V2h5m2 12h5V9"} />
            </svg>
          </button>
          <CollapseButton open onToggle={onClose} label="results" />
        </div>
        <div ref={body} className="res__body subs" tabIndex={-1}>
          {signedIn ? <ProblemSubmissions judge={judge} visible={open} /> : <SignInToJudge problem={problem} />}
        </div>
      </div>
    </div>
  );
}
