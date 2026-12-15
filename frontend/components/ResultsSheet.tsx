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

const MIN = 22;
const MAX = 92;

const clamp = (n: number) => clampPct(n, MIN, MAX);

const VIEWS = ["run", "submissions"] as const;

/** Results arrive over the editor. Not a modal: the editor stays live underneath. */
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
}) {
  const box = useRef<HTMLDivElement>(null);

  // the sheet turns to whatever was just asked for; the switch turns it back
  const [view, setView] = useState<ResultsView>(() =>
    busy === "submit" || (!busy && submissions.length > 0 && !run) ? "submissions" : "run",
  );
  const [was, setWas] = useState(busy);
  if (was !== busy) {
    setWas(busy);
    if (busy) setView(busy === "run" ? "run" : "submissions");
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
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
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
        onReset={() => onHeight(48)}
      />

      <div className="sheet__head">
        <Segmented
          options={VIEWS}
          value={view}
          onChange={setView}
          label={(v) =>
            v === "run" ? "last run" : `submissions${submissions.length ? ` · ${submissions.length}` : ""}`
          }
        />
        {busy && (
          <span className="mono dim sheet__wait">{busy === "run" ? "running…" : "judging…"}</span>
        )}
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
        view={view}
        run={run}
        submissions={submissions}
        busy={busy}
        error={error}
        language={language}
      />
    </div>
  );
}
