"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type SetStateAction,
} from "react";
import { JudgeResults, type ResultsView } from "./JudgeResults";
import { Resizer, Segmented, clampPct } from "./ui";
import type { Language } from "@/lib/content";
import type { RunResult, Submission } from "@/lib/judge";

const MIN = 26;
const MAX = 90;
export const DEFAULT_HEIGHT = 56;

const clamp = (n: number) => clampPct(n, MIN, MAX);

const VIEWS = ["run", "submissions"] as const;

/** The results share the pane with the live editor. */
export function ResultsSheet({
  open,
  onClose,
  height,
  onHeight,
  run,
  submissions,
  busy,
  error,
  language,
  sampleCount,
  action,
  clearError,
}: {
  open: boolean;
  onClose: () => void;
  /** share of the workbench the sheet covers, in percent */
  height: number;
  /** the state setter itself, so repeated nudges compose instead of racing */
  onHeight: Dispatch<SetStateAction<number>>;
  run: RunResult | null;
  submissions: Submission[];
  busy: "run" | "submit" | null;
  error: string | null;
  language: Language;
  sampleCount?: number;
  action?: "run" | "submit";
  clearError?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);

  const target = (busy ?? action ?? (submissions.length && !run ? "submit" : "run")) === "submit"
    ? "submissions" : "run";
  const [view, setView] = useState<ResultsView>(target);
  const request = busy ?? (error ? `error-${target}` : null);
  const [previous, setPrevious] = useState(request);
  if (previous !== request) {
    setPrevious(request);
    if (request) setView(target);
  }

  const move = useCallback(
    (clientY: number) => {
      const r = box.current?.parentElement?.getBoundingClientRect();
      if (!r) return;
      onHeight(clamp(((r.bottom - clientY) / r.height) * 100));
    },
    [onHeight],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        if (document.querySelector(".wb .pop__panel")) return;
        // Escape in the code only leaves the code; a second one, from outside it, closes the sheet
        if (e.target instanceof Element && e.target.closest(".ed")) return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={box}
      className="sheet"
      style={{ "--sheet": `${height}%` } as CSSProperties}
      role="region"
      aria-label="Results"
    >
      <Resizer
        axis="y"
        label="Resize results"
        onMove={move}
        onNudge={(step) => onHeight((h) => clamp(h - step * 4))}
        onReset={() => onHeight(DEFAULT_HEIGHT)}
      />

      <div className="sheet__head">
        <Segmented
          options={VIEWS}
          value={view}
          onChange={setView}
          label={(v) => v === "run" ? "last run" : "submissions"}
        />
        <button type="button" className="sheet__x sheet__size"
          aria-label={height === MAX ? "Restore results" : "Expand results"}
          onClick={() => onHeight(height === MAX ? DEFAULT_HEIGHT : MAX)}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden>
            <path d={height === MAX ? "M1 6h5V1m4 14v-5h5" : "M2 7V2h5m2 12h5V9"} />
          </svg>
        </button>
        <button
          type="button"
          className="sheet__x"
          onClick={onClose}
          aria-label="Close results"
          title="Close (esc)"
        >
          ✕
        </button>
      </div>

      <JudgeResults
        key={view + (request ?? "")}
        view={view}
        sampleCount={sampleCount}
        clearError={clearError}
        run={run}
        submissions={submissions}
        busy={busy}
        error={view === target ? error : null}
        language={language}
      />
    </div>
  );
}
