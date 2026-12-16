"use client";

import { useState, type ReactNode } from "react";
import { ProblemStatement } from "../ProblemStatement";
import { BarButton, ConfirmButton, PageBar, Segmented, TextField, TextLink, toast } from "../ui";
import { SectionSlot } from "./SectionActions";
import { PublishDialog } from "./PublishDialog";
import { Overview } from "./tabs/Overview";
import { StatementTab } from "./tabs/StatementTab";
import { FilesTab } from "./tabs/FilesTab";
import { ConstraintsTab } from "./tabs/ConstraintsTab";
import { FormatTab } from "./tabs/FormatTab";
import { SolutionTab } from "./tabs/SolutionTab";
import { TestsTab } from "./tabs/TestsTab";
import { CheckerTab } from "./tabs/CheckerTab";
import { TABS } from "@/lib/labs";
import {
  PREVIEW_CODE,
  patchProject,
  toProblem,
  unpublish,
  useBuild,
  useSaveState,
  type SaveState,
  type Stored,
} from "@/lib/projects";
import { useUrlState } from "@/lib/urlstate";
import { reason } from "@/lib/api";

const VIEWS = ["build", "preview"] as const;

const PANELS: Record<string, (p: { project: Stored }) => ReactNode> = {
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
export function ProjectView({ project }: { project: Stored }) {
  const { get, set } = useUrlState();
  const save = useSaveState(project.id);
  const { tests: builds } = useBuild(project.id);
  const [renaming, setRenaming] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const own = project.role === "owner";
  const published = project.published;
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
      <PageBar
        back={{ onClick: () => set({ project: null, tab: null, view: null }), label: "projects" }}
        end={
          <>
            <span className="bar__slot" ref={setSlot} />
            <Segmented
              options={VIEWS}
              value={view}
              onChange={(v) => set({ view: v === "build" ? null : v })}
            />
            <BarButton onClick={() => setRenaming((r) => !r)} expanded={renaming}>
              rename
            </BarButton>
            {own && (
              <BarButton on onClick={() => setPublishing(true)}>
                {published ? "publish again" : "publish"}
              </BarButton>
            )}
          </>
        }
      >
        <span className="mono bar__name" title={project.name}>
          {project.name}
        </span>
        <SaveNote save={save} />
      </PageBar>

      {published?.withdrawn && (
        <div className="strip">
          <span className="mono dim">
            <TextLink href={`/problemset/${published.code}`}>{published.code}</TextLink> is out of the
            problemset. Its page and submissions stay, and publishing again brings it back under its code.
          </span>
        </div>
      )}
      {published && !published.withdrawn && (
        <div className="strip">
          <span className="mono dim">
            Published as <TextLink href={`/problemset/${published.code}`}>{published.code}</TextLink>
            {published.approved ? ", approved." : ", waiting for an operator to review it."} Edits here
            reach the problem when it is published again.
          </span>
          {own && (
            <ConfirmButton
              onConfirm={() =>
                void unpublish(project.id, published).then(
                  () => toast(`${published.code} is out of the problemset`),
                  (e) => toast(reason(e)),
                )
              }
              question="Take the problem out of the problemset?"
              detail={`${published.code} keeps its page and submissions; publishing again brings it back`}
              confirm="unpublish"
            >
              unpublish
            </ConfirmButton>
          )}
        </div>
      )}

      {publishing && (
        <PublishDialog
          project={project}
          onClose={() => setPublishing(false)}
          onPick={(section) => set({ tab: section === TABS[0].id ? null : section, view: null })}
        />
      )}

      {renaming && (
        <div className="strip">
          <label className="mono dim strip__field">
            project name
            <TextField
              variant="mono"
              value={project.name}
              autoFocus
              onChange={(name) => patchProject(project.id, { name })}
              onEnter={() => setRenaming(false)}
            />
          </label>
          <BarButton onClick={() => setRenaming(false)}>done</BarButton>
        </div>
      )}

      {view === "preview" ? (
        <>
          {/* the segmented control above is the way back, so this only reports */}
          <ProblemStatement problem={toProblem(project, PREVIEW_CODE, project.owner, builds)} />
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

/** Whether what was typed is kept yet. */
function SaveNote({ save }: { save: SaveState }) {
  if (save === "saved") return <span className="mono dim plain">saved</span>;
  if (save === "saving") return <span className="mono dim plain">saving…</span>;
  return (
    <span className="mono acc plain" title={save.failed}>
      not saved: {save.failed}
    </span>
  );
}
