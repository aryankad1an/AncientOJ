"use client";

import { useEffect, useRef } from "react";
import { StepMeter, Spot, TextButton, spot, tip } from "../ui";
import { SectionMark, SectionPicker, type Section } from "./SectionPicker";
import { languageById } from "@/lib/content";
import { TABS, checkerLabel, isStarter } from "@/lib/labs";
import { words } from "@/lib/markdown";
import { usePhone } from "@/lib/media";
import { toChecker, validates, type Checks, type Level, type Project, type SaveState } from "@/lib/projects";
import { revealChosen } from "@/lib/strip";

/** The page of checks: opened beside the sections, and not one of them. */
export const CHECKS = "checks";

const several = (n: number, what: string) => (n ? `${n} ${what}${n === 1 ? "" : "s"}` : "none yet");

/** What is in a section, in a few words. */
function gistOf(project: Project, id: string): string {
  const { doc, solution, tests, files } = project;
  switch (id) {
    case "overview": return "title, limits, authors";
    case "statement": return several(words(`${doc.statement} ${doc.input} ${doc.output} ${doc.notes}`), "word");
    case "solution": return isStarter("solution", solution.code) ? "not written" : languageById(solution.lang).label;
    case "tests": return several(tests.length, "test");
    case "validator": return validates(project) ? "on" : "off";
    case "checker": return checkerLabel(toChecker(project));
    case "files": return several(files.length, "picture");
    default: return "";
  }
}

/** The sections, each marked by the last check, which stays up while typing. */
export function ProjectNav({
  project,
  checks,
  tab,
  expanded,
  onToggle,
  onPick,
  save,
  running,
}: {
  project: Project;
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

  const sections: Omit<Section, "gist">[] = TABS.map(({ id, label }) => {
    const issue = pending.has(id);
    const spare = !issue && optional.has(id);
    return {
      id,
      label,
      state: !report ? undefined : issue ? "needs work" : spare ? "optional, has a warning" : "ready",
      sign: report ? { is: issue ? "○" : spare ? "!" : "✓", ready: !issue && !spare, optional: spare } : { is: "·" },
    };
  });

  if (usePhone()) {
    return (
      <SectionPicker
        sections={[
          ...sections.map((s) => ({ ...s, gist: gistOf(project, s.id) })),
          { id: CHECKS, label: "Checks", gist: "what publishing will do" },
        ]}
        at={tab}
        caption={failed ? "not checked" : caption}
        onPick={onPick}
      />
    );
  }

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
      {sections.map((t, i) => (
        <button
          key={t.id}
          type="button"
          className="rail__t mono"
          data-on={tab === t.id}
          aria-current={tab === t.id ? "page" : undefined}
          aria-label={t.state ? `${t.label}, ${t.state}` : t.label}
          {...tip(t.label, true)}
          onClick={() => onPick(t.id)}
        >
          <span className="rail__n">{String(i + 1).padStart(2, "0")}</span>
          <span className="rail__l">{t.label}</span>
          <SectionMark sign={t.sign} />
        </button>
      ))}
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
