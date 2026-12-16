"use client";

import { useLayoutEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { JudgeResults, ProblemHistory, runSummary } from "./JudgeResults";
import { CustomInput } from "./Workbench";
import { BarLink, CollapseButton, Field, Resizer, Segmented, clampPct } from "./ui";
import { problemHref, verdictLabel, type FullProblem } from "@/lib/content";
import { signInHref } from "@/lib/nav";
import type { Action, Runner } from "@/lib/runner";

const MAX = 85;
const clamp = (height: number) => clampPct(height, 24, MAX);

function feedback(judge: Runner) {
  if (judge.busy === "submit") return judge.uncertain
    ? "Checking whether your submission was saved…" : "Judging all tests…";
  if (judge.busy) return judge.mode === "custom" ? "Running custom input…" : "Running samples…";
  if (judge.error) return judge.error.action === "submit" ? "Submission failed" : "Run failed";
  if (judge.completed === "run") return "Private run · " + runSummary(judge.runs[0]);
  const saved = judge.history.items[0];
  if (judge.completed && saved) return `Submission · ${saved.verdict} · ${verdictLabel(saved.verdict)}`;
  return "";
}

export function ResultsSheet({ open, height, onHeight, onClose, onOpen, view, setView,
  judge, signedIn, reveal, problem, editing, onSend }: {
  open: boolean;
  height: number;
  onHeight: Dispatch<SetStateAction<number>>;
  onClose: () => void;
  onOpen: () => void;
  view: Action;
  setView: (view: Action) => void;
  judge: Runner;
  signedIn: boolean;
  reveal: number;
  problem: FullProblem;
  editing: boolean;
  onSend: (action: Action) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const previous = useRef(48);
  const status = feedback(judge);
  const runPanel = useRef<HTMLDivElement>(null);
  const submissions = useRef<HTMLDivElement>(null);
  // The custom form can fill a small sheet. Scroll after the output has a
  // layout, since there may be no scroll range when the request starts.
  useLayoutEffect(() => {
    if (judge.busy === "submit" && submissions.current) submissions.current.scrollTop = 0;
    if (judge.busy === "run" && runPanel.current) runPanel.current.scrollTop = 0;
  }, [judge.busy]);
  useLayoutEffect(() => {
    const panel = runPanel.current;
    if (!panel?.clientHeight || !judge.runs[0]?.custom) return;
    const controls = panel.querySelector<HTMLElement>(".wb__custom");
    const options = panel.querySelector<HTMLElement>(".run-options");
    if (controls && options && panel.scrollTop === 0) {
      const top = controls.offsetHeight + options.offsetHeight;
      if (panel.clientHeight - top < 220) panel.scrollTop = top;
    }
  }, [judge.runs]);
  const move = (y: number) => {
    const parent = box.current?.parentElement;
    const rect = parent?.getBoundingClientRect();
    if (rect?.height) onHeight(clamp(100 * (rect.bottom - y) / rect.height));
  };
  const notice = (action: Action) => (
    <>
      {judge.busy === action && <><div className="res__bar" /><p className="res__idle">{status}</p></>}
      {judge.error?.action === action && (
        <p role="alert" className="res__err">
          {judge.error.message}
          {judge.uncertain && action === "submit" ? <button onClick={judge.check}>Check history</button> :
            judge.error.message.startsWith("Reload") ? <button onClick={() => location.reload()}>Reload</button> :
              <button onClick={judge.clearError}>Dismiss</button>}
        </p>
      )}
    </>
  );
  return (
    <div className="results-dock">
      <span className="sr-only" role="status" aria-atomic="true">{judge.error ? "" : status}</span>
      <button type="button" className="wb__status" aria-expanded={false} hidden={open}
        onClick={() => {
          onOpen();
          requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('[data-on="true"]')?.focus());
        }}>
        <span className="mono">Results</span>
        <span className="res__meta">{status}</span>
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
          <Field label="Show">
            <Segmented options={["run", "submit"] as const} value={view} onChange={setView}
              label={v => v === "run" ? "runs" : "submissions"} />
          </Field>
          <span className="sheet__context">{view === "run" ? "Private · This visit only" : problem.title}</span>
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
        {!signedIn ? (
          <div className="run-options">Sign in to run or submit code. <BarLink href={signInHref(problemHref(problem.code))}>Sign in</BarLink></div>
        ) : (
          <>
            <div ref={runPanel} hidden={view !== "run"} className="res__body">
              <div className="run-options">
                <Field label="Run on">
                  <Segmented options={["samples", "custom"] as const} value={judge.mode} onChange={judge.setMode}
                    label={v => v === "samples" ? "samples" : "custom input"} />
                </Field>
                <span className="run-private">Private</span>
              </div>
              {judge.mode === "custom" && <CustomInput value={judge.custom} onChange={judge.setCustom}
                sample={problem.samples[0]?.input} onSend={action => { if (editing) onSend(action); }} />}
              {notice("run")}
              {!judge.runs.length && !judge.busy && !judge.error && judge.mode === "samples" &&
                <p className="res__idle">{editing ? "Run samples to compare your output with the examples." : "Open the editor to run your code."}</p>}
              <JudgeResults runs={judge.runs} />
            </div>
            <div ref={submissions} hidden={view !== "submit"} className="res__body">
              {notice("submit")}
              {judge.uncertain && !judge.busy && judge.error?.action !== "submit" &&
                <button className="res__idle" onClick={judge.check}>Check history</button>}
              {(judge.busy !== "submit" || judge.history.items.length > 0) &&
                <ProblemHistory history={judge.history} reveal={reveal} visible={open && view === "submit"} />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
