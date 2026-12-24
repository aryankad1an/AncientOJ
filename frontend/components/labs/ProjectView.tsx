"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ProblemStatement } from "../ProblemStatement";
import { BackLink, BarButton, PageBar, Segmented, TextButton } from "../ui";
import { ProjectNav } from "./ProjectNav";
import { RenameProject } from "./RenameProject";
import { PublishDialog } from "./PublishDialog";
import { PublishState } from "./PublishState";
import { Overview } from "./tabs/Overview";
import { focusPiece, StatementTab } from "./tabs/StatementTab";
import { FilesTab } from "./tabs/FilesTab";
import { ConstraintsTab } from "./tabs/ConstraintsTab";
import { FormatTab } from "./tabs/FormatTab";
import { SolutionTab } from "./tabs/SolutionTab";
import { TestsTab } from "./tabs/TestsTab";
import { CheckerTab } from "./tabs/CheckerTab";
import { TABS } from "@/lib/labs";
import {
  PREVIEW_CODE,
  flush,
  toProblem,
  useBuild,
  useSaveState,
  type DocField,
  type Stored,
} from "@/lib/projects";
import { useUrlState } from "@/lib/urlstate";
import { readStored, writeStored } from "@/lib/drafts";

/** Whether the section list was left folded, kept between visits. */
const RAIL_KEY = "aoj:labs:rail";

const VIEWS = ["build", "preview"] as const;

const PANELS: Record<string, (p: { project: Stored }) => ReactNode> = {
  overview: Overview,
  statement: StatementTab,
  files: FilesTab,
  constraints: ConstraintsTab,
  /* input validation is off for now: its section comes back with its tab in data/labs.json */
  format: FormatTab,
  solution: SolutionTab,
  checker: CheckerTab,
};

/** One project, open. The section and the view live in the URL. */
export function ProjectView({ project }: { project: Stored }) {
  const { get, set } = useUrlState();
  const save = useSaveState(project.id);
  const { tests: builds, running } = useBuild(project.id, project.revision);
  const [renaming, setRenaming] = useState(false);
  const [dialog, setDialog] = useState<"checks" | "publish" | null>(null);
  const own = project.role === "owner";
  const published = project.published;
  const live = !!published && !published.withdrawn;
  const behind = live && (published.edited || save !== "saved");
  const [rail, setRail] = useState(() => readStored(RAIL_KEY) !== "shut");
  // the panel slides with the rail once it is folded by hand, not as the page opens
  const [moved, setMoved] = useState(false);
  const fold = () => {
    setMoved(true);
    setRail(!rail);
    writeStored(RAIL_KEY, rail ? "shut" : "open");
  };

  const wanted = get("tab");
  const tab = TABS.some((t) => t.id === wanted) ? wanted : TABS[0].id;
  const view = get("view") === "preview" ? "preview" : "build";
  const Panel = PANELS[tab] ?? Overview;
  const index = TABS.findIndex((t) => t.id === tab);
  const prev = TABS[index - 1];
  const next = TABS[index + 1];
  const panel = useRef<HTMLDivElement>(null);
  const [piece, setPiece] = useState<DocField>();
  const [target, setTarget] = useState<{ id: string } | null>(null);
  const pick = (section: string, test?: string, field?: DocField) => {
    setPiece(field);
    setTarget(test ? { id: test } : null);
    set({ tab: section === TABS[0].id ? null : section, view: null });
  };
  useEffect(() => {
    if (tab === "statement" && piece && view === "build") {
      focusPiece(piece);
      return;
    }
    if (tab === "tests" && target && view === "build") return;
    window.scrollTo(0, 0);
    panel.current?.focus({ preventScroll: true });
  }, [tab, view, target, piece]);

  return (
    <main className="lab-project">
      <PageBar
        back={{ onClick: () => set({ project: null, tab: null, view: null }), label: "projects" }}
        end={
          <>
            <Segmented
              options={VIEWS}
              value={view}
              label={(v) => (v === "build" ? "edit" : "preview")}
              onChange={(v) => {
                if (view === v) return;
                setPiece(undefined);
                setTarget(null);
                set({ view: v === "build" ? null : v });
              }}
            />
            {published && <PublishState project={{ ...project, published }} behind={behind} />}
            {own && (
              <BarButton
                on={!live || behind}
                disabled={live && !behind}
                title={live && !behind ? "nothing has changed since it was published" : undefined}
                onClick={() => setDialog("publish")}
              >
                {live ? "publish edits" : published ? "publish again" : "publish"}
              </BarButton>
            )}
          </>
        }
      >
        <h1 className="bar__name" title={project.name}>
          {project.name}
        </h1>
        <TextButton onClick={() => setRenaming(true)}>rename</TextButton>
        <span
          className="mono dim plain lab-save"
          role="status"
          data-error={typeof save === "object" || undefined}
        >
          {save === "saved" ? (
            "Saved"
          ) : save === "saving" ? (
            "Saving…"
          ) : (
            <TextButton onClick={() => void flush(project.id).catch(() => {})}>retry save</TextButton>
          )}
        </span>
      </PageBar>

      {typeof save === "object" && (
        <div className="strip" role="alert">
          <span className="mono acc plain">Changes couldn’t be saved. {save.failed}</span>
        </div>
      )}

      {dialog && (
        <PublishDialog
          project={project}
          reviewOnly={dialog === "checks"}
          onClose={() => setDialog(null)}
          onPick={pick}
        />
      )}

      {renaming && <RenameProject project={project} onClose={() => setRenaming(false)} />}

      {view === "preview" ? (
        <div ref={panel} tabIndex={-1} className="lab-preview" role="region" aria-label="Problem preview">
          <ProblemStatement
            problem={toProblem(project, published?.code ?? PREVIEW_CODE, project.owner, builds)}
            onEdit={(section, field) => pick(section, undefined, field)}
          />
        </div>
      ) : (
        <div className="wsp" data-rail={rail ? "open" : "shut"} data-moved={moved || undefined}>
          <ProjectNav
            project={project}
            tab={tab}
            expanded={rail}
            onToggle={fold}
            onReview={() => setDialog("checks")}
            onPick={pick}
            save={save}
            running={running}
          />
          <div className="tabs__panel" ref={panel} tabIndex={-1} role="region" aria-label={TABS[index].label}>
            {tab === "tests" ? <TestsTab project={project} target={target} /> : <Panel project={project} />}
            <nav className="lab-foot" aria-label="Adjacent sections">
              {prev && <BackLink onClick={() => pick(prev.id)}>{prev.label}</BackLink>}
              {next ? (
                <BackLink dir="on" onClick={() => pick(next.id)}>
                  {next.label}
                </BackLink>
              ) : (
                <BackLink dir="on" onClick={() => set({ view: "preview" })}>
                  preview problem
                </BackLink>
              )}
            </nav>
          </div>
        </div>
      )}
    </main>
  );
}
