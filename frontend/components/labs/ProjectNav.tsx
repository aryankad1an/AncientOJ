"use client";

import { useEffect, useRef, useState } from "react";
import { StepMeter, TextButton } from "../ui";
import { TABS } from "@/lib/labs";
import { labs, type Readiness, type SaveState, type Stored } from "@/lib/projects";
import { revealChosen } from "@/lib/strip";

/** Ask the publisher about a settled revision. Keep the last marks in place while typing. */
export function ProjectNav({
  project,
  tab,
  expanded,
  onToggle,
  onPick,
  onReview,
  save,
  running,
}: {
  project: Stored;
  tab: string;
  expanded: boolean;
  onToggle: () => void;
  onReview: () => void;
  onPick: (id: string) => void;
  save: SaveState;
  running: boolean;
}) {
  const rail = useRef<HTMLElement>(null);
  const [report, setReport] = useState<Readiness | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const { id, revision, files } = project;
  useEffect(() => revealChosen(rail.current, '[aria-current="page"]'), [tab]);
  useEffect(() => {
    if (save !== "saved" || running) return;
    let active = true;
    const timer = setTimeout(() => {
      labs.readiness(id).then(
        (data) => {
          if (!active) return;
          setReport(data);
          setFailed(false);
        },
        () => {
          if (!active) return;
          setReport(null);
          setFailed(true);
        },
      );
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, revision, files, running, save, retry]);

  const pending = new Set(report?.issues.map((issue) => issue.section));
  const done = TABS.filter((t) => !pending.has(t.id)).length;
  const caption = running
    ? "Building tests…"
    : save !== "saved"
      ? "Last saved checks"
      : report
        ? `${done} of ${TABS.length} ready`
        : "Checking…";

  return (
    <nav className="rail" ref={rail} aria-label="Project sections">
      <button
        type="button"
        className="rail__head mono"
        aria-expanded={expanded}
        aria-label={expanded ? "Hide the section list" : "Show the section list"}
        title={expanded ? "Collapse sidebar" : "Expand sidebar"}
        onClick={onToggle}
      >
        <svg className="rail__chev" viewBox="0 0 12 12" aria-hidden>
          <path d="M4.5 3 L7.5 6 L4.5 9" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
        <span className="rail__cap">Sections</span>
      </button>
      {TABS.map((t, i) => {
        const issue = report?.issues.find((x) => x.section === t.id);
        const state = !report ? "" : issue ? "needs work" : "ready";
        return (
          <button
            key={t.id}
            type="button"
            className="rail__t mono"
            data-on={tab === t.id}
            aria-current={tab === t.id ? "page" : undefined}
            aria-label={state ? `${t.label}, ${state}` : t.label}
            title={issue ? `${t.label} — ${issue.text}` : t.label}
            onClick={() => onPick(t.id)}
          >
            <span className="rail__n">{String(i + 1).padStart(2, "0")}</span>
            <span className="rail__l">{t.label}</span>
            <span className="rail__mark" aria-hidden data-ready={(report && !issue) || undefined}>
              {report ? (issue ? "○" : "✓") : "·"}
            </span>
          </button>
        );
      })}
      <div className="rail__progress mono">
        {failed ? (
          <TextButton
            onClick={() => {
              setFailed(false);
              setRetry(retry + 1);
            }}
          >
            retry checks
          </TextButton>
        ) : (
          <>
            <span>{caption}</span>
            {report && <StepMeter label="Sections ready to publish" total={TABS.length} value={done} />}
            <TextButton onClick={onReview}>review checks →</TextButton>
          </>
        )}
      </div>
    </nav>
  );
}
