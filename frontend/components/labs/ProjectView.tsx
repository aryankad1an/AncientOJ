"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ProblemStatement } from "../ProblemStatement";
import { BackLink, BarButton, ConfirmButton, PageBar, Segmented, TextButton, TextLink, toast } from "../ui";
import { ProjectNav } from "./ProjectNav";
import { RenameProject } from "./RenameProject";
import { PublishDialog } from "./PublishDialog";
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
  unpublish,
  useBuild,
  useSaveState,
  type DocField,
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
  const [rail, setRail] = useState(true);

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
            {own && (
              <BarButton on onClick={() => setDialog("publish")}>
                {published ? "publish again" : "publish"}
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

      {published?.withdrawn && (
        <div className="strip">
          <span className="mono plain dim">
            <TextLink href={`/problemset/${published.code}`}>{published.code}</TextLink> is withdrawn.
            Publishing again restores it under the same code.
          </span>
        </div>
      )}
      {published && !published.withdrawn && (
        <div className="strip">
          <span className="mono plain dim">
            Published as <TextLink href={`/problemset/${published.code}`}>{published.code}</TextLink>
            {published.approved ? " · approved" : " · awaiting review"}. Publish again to make edits public.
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
        <div className="wsp" data-rail={rail ? "open" : "shut"}>
          <ProjectNav
            project={project}
            tab={tab}
            expanded={rail}
            onToggle={() => setRail(!rail)}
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
