"use client";

import { useState, type ReactNode } from "react";
import { ProblemStatement } from "../ProblemStatement";
import { BarButton, Segmented } from "../ui";
import { SectionSlot } from "./SectionActions";
import { Overview } from "./tabs/Overview";
import { StatementTab } from "./tabs/StatementTab";
import { FilesTab } from "./tabs/FilesTab";
import { ConstraintsTab } from "./tabs/ConstraintsTab";
import { FormatTab } from "./tabs/FormatTab";
import { SolutionTab } from "./tabs/SolutionTab";
import { TestsTab } from "./tabs/TestsTab";
import { CheckerTab } from "./tabs/CheckerTab";
import { TABS } from "@/lib/labs";
import { PREVIEW_CODE, patchProject, toProblem, type Project } from "@/lib/projects";
import { useUrlState } from "@/lib/urlstate";
import { useProfile } from "@/lib/profile";

const VIEWS = ["build", "preview"] as const;

const PANELS: Record<string, (p: { project: Project }) => ReactNode> = {
  overview: Overview,
  statement: StatementTab,
  files: FilesTab,
  constraints: ConstraintsTab,
  format: FormatTab,
  solution: SolutionTab,
  tests: TestsTab,
  checker: CheckerTab,
};

/** One project, open. The section and the view live in the URL. */
export function ProjectView({ project }: { project: Project }) {
  const { get, set } = useUrlState();
  const me = useProfile();
  const [renaming, setRenaming] = useState(false);
  const [rail, setRail] = useState(true);
  /* the bar is rendered before the panel, so the node it hangs its controls in
     is state rather than a ref — the portal needs it on the same pass */
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  const wanted = get("tab");
  const tab = TABS.some((t) => t.id === wanted) ? wanted : TABS[0].id;
  const view = get("view") === "preview" ? "preview" : "build";
  const Panel = PANELS[tab] ?? Overview;

  return (
    <>
      <div className="subbar">
        <div className="bar">
          <button
            type="button"
            className="mono dim backlink"
            onClick={() => set({ project: null, tab: null, view: null })}
          >
            ← projects
          </button>
          <span className="mono bar__name" title={project.name}>{project.name}</span>
          <span className="mono dim plain">saved as you type</span>
          <span className="bar__end">
            <span className="bar__slot" ref={setSlot} />
            <Segmented
              options={VIEWS}
              value={view}
              onChange={(v) => set({ view: v === "build" ? null : v })}
            />
            <BarButton onClick={() => setRenaming((r) => !r)} expanded={renaming}>
              rename
            </BarButton>
          </span>
        </div>
      </div>

      {renaming && (
        <div className="strip">
          <label className="mono dim strip__field">
            project name
            <input
              className="frm__in frm__in--mono"
              value={project.name}
              autoFocus
              onChange={(e) => patchProject(project.id, { name: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && setRenaming(false)}
            />
          </label>
          <BarButton onClick={() => setRenaming(false)}>done</BarButton>
        </div>
      )}

      {view === "preview" ? (
        <>
          {/* the segmented control above is the way back, so this only reports */}
          <ProblemStatement problem={toProblem(project, PREVIEW_CODE, me.username)} />
        </>
      ) : (
        <div className="wsp" data-rail={rail ? "open" : "shut"}>
          <nav className="rail" aria-label="Project sections">
            <button
              type="button"
              className="rail__head mono"
              aria-expanded={rail}
              aria-label={rail ? "Hide the section list" : "Show the section list"}
              title={rail ? "Hide the section list" : "Show the section list"}
              onClick={() => setRail((r) => !r)}
            >
              <span className="rail__chev" aria-hidden>
                {rail ? "\u2039" : "\u203a"}
              </span>
              <span className="rail__cap">sections</span>
            </button>

            {TABS.map((t, i) => (
              <button
                key={t.id}
                type="button"
                className="rail__t mono"
                data-on={tab === t.id}
                aria-current={tab === t.id ? "page" : undefined}
                /* retracted the label is gone, so the numeral needs a name */
                title={rail ? undefined : t.label}
                onClick={() => set({ tab: t.id === TABS[0].id ? null : t.id })}
              >
                <span className="rail__n">{String(i + 1).padStart(2, "0")}</span>
                <span className="rail__l">{t.label}</span>
                {!rail && <span className="sr-only">{t.label}</span>}
              </button>
            ))}
          </nav>

          <div className="tabs__panel">
            <SectionSlot value={slot}>
              <Panel project={project} />
            </SectionSlot>
          </div>
        </div>
      )}
    </>
  );
}
