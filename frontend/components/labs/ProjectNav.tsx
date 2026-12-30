"use client";

import { useEffect, useRef } from "react";
import { StepMeter, Spot, TextButton, spot, tip } from "../ui";
import { TABS } from "@/lib/labs";
import type { Checks, Level, SaveState } from "@/lib/projects";
import { revealChosen } from "@/lib/strip";

/** The page of checks: opened beside the sections, and not one of them. */
export const CHECKS = "checks";

/** The sections, each marked by the last check, which stays up while typing. */
export function ProjectNav({
  checks,
  tab,
  expanded,
  onToggle,
  onPick,
  save,
  running,
}: {
  checks: Checks;
  tab: string;
  expanded: boolean;
  onToggle: () => void;
  onPick: (id: string) => void;
  save: SaveState;
  running: boolean;
}) {
  const rail = useRef<HTMLElement>(null);
  const { report, failed, retry } = checks;
  useEffect(() => revealChosen(rail.current, '[aria-current="page"]'), [tab]);

  const about = (level: Level) => new Set(report?.issues.filter((i) => i.level === level).map((i) => i.section));
  const pending = about("error");
  const optional = about("warning");
  const done = TABS.filter((t) => !pending.has(t.id)).length;
  const caption = running
    ? "Building tests…"
    : save !== "saved"
      ? "Checks as last saved"
      : report
        ? `${done} of ${TABS.length} ready`
        : "Checking…";

  return (
    <nav className="rail" ref={rail} aria-label="Project sections">
      <button
        type="button"
        className="rail__head mono"
        {...spot(expanded && "rail")}
        aria-expanded={expanded}
        aria-label={expanded ? "Hide the section list" : "Show the section list"}
        {...tip(expanded ? "Collapse sidebar" : "Expand sidebar", true)}
        onClick={onToggle}
      >
        <svg className="rail__chev" viewBox="0 0 12 12" aria-hidden>
          <path d="M4.5 3 L7.5 6 L4.5 9" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
        <span className="rail__cap">Sections</span>
      </button>
      {TABS.map((t, i) => {
        const issue = pending.has(t.id);
        const spare = !issue && optional.has(t.id);
        const state = !report ? "" : issue ? "needs work" : spare ? "optional, has a warning" : "ready";
        return (
          <button
            key={t.id}
            type="button"
            className="rail__t mono"
            data-on={tab === t.id}
            aria-current={tab === t.id ? "page" : undefined}
            aria-label={state ? `${t.label}, ${state}` : t.label}
            {...tip(t.label, true)}
            onClick={() => onPick(t.id)}
          >
            <span className="rail__n">{String(i + 1).padStart(2, "0")}</span>
            <span className="rail__l">{t.label}</span>
            <span className="rail__mark" aria-hidden data-ready={(report && !issue && !spare) || undefined} data-optional={spare || undefined}>
              {report ? (issue ? "○" : spare ? "!" : "✓") : "·"}
            </span>
          </button>
        );
      })}
      <div className="rail__progress mono">
        {failed ? (
          <TextButton onClick={retry}>retry checks</TextButton>
        ) : (
          <>
            <span>{caption}</span>
            {report && <StepMeter label="Sections ready to publish" total={TABS.length} value={done} />}
            <Spot name={tab !== CHECKS && "checks"}>
              <TextButton onClick={() => onPick(CHECKS)}><span className="rail__verb">review</span> checks →</TextButton>
            </Spot>
          </>
        )}
      </div>
    </nav>
  );
}
