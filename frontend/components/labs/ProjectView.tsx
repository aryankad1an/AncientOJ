"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ProblemStatement, type Piece } from "../ProblemStatement";
import { BackLink, BarButton, ConfirmButton, EditableText, PageBar, ReadOnly, Segmented, Spot, TextButton, spot, tip, toast } from "../ui";
import { CODE } from "./CodeField";
import { CHECKS, ProjectNav } from "./ProjectNav";
import { PublishState, UNCHANGED } from "./PublishState";
import { Overview } from "./tabs/Overview";
import { focusPiece, StatementTab } from "./tabs/StatementTab";
import { FilesTab } from "./tabs/FilesTab";
import { FormatTab } from "./tabs/FormatTab";
import { SolutionTab } from "./tabs/SolutionTab";
import { TestsTab } from "./tabs/TestsTab";
import { CheckerTab } from "./tabs/CheckerTab";
import { ChecksTab } from "./tabs/ChecksTab";
import { Warnings } from "./Warnings";
import { TABS } from "@/lib/labs";
import {
  PREVIEW_CODE,
  buildTrouble,
  flush,
  onBuildEnd,
  patchProject,
  readOnlyWhy,
  toProblem,
  useBuild,
  usePublish,
  useReadiness,
  warningsOf,
  useSaveState,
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
  /* input validation is off for now: its section comes back with its tab in data/labs.json */
  format: FormatTab,
  solution: SolutionTab,
  checker: CheckerTab,
};

/**
 * One project, open. The section and the view live in the URL. An operator
 * looking over somebody else's has the same view, with every entry locked.
 */
export function ProjectView({ project }: { project: Stored }) {
  return (
    <ReadOnly why={readOnlyWhy(project)}>
      <Open project={project} />
    </ReadOnly>
  );
}

function Open({ project }: { project: Stored }) {
  const { get, set } = useUrlState();
  const save = useSaveState(project.id);
  const { tests: builds, running } = useBuild(project.id, project.revision);
  const checks = useReadiness(project, save, running);
  /* whichever section a run was started from, and wherever its test stands, what went wrong is said in view */
  const { id, tests } = project;
  useEffect(
    () =>
      onBuildEnd((e) => {
        const said = e.id === id ? buildTrouble(tests, e.build, e.error, e.only) : "";
        if (said) toast(said, { error: true });
      }),
    [id, tests],
  );
  const own = project.role === "owner";
  const viewing = project.role === "viewer";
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
  const checking = wanted === CHECKS;
  const tab = checking || TABS.some((t) => t.id === wanted) ? wanted : TABS[0].id;
  const view = get("view") === "preview" ? "preview" : "build";
  const Panel = PANELS[tab] ?? Overview;
  const index = TABS.findIndex((t) => t.id === tab);
  const prev = checking ? undefined : TABS[index - 1];
  const next = checking ? undefined : TABS[index + 1];
  const publishing = usePublish(project, checks, builds, (text, error) => toast(text, { error }));
  const warnings = warningsOf(checks.report);
  const [warned, setWarned] = useState(false);
  /* the last one put right takes the list with it: the next to turn up does not open it by itself */
  const [some, setSome] = useState(false);
  if (some !== warnings.length > 0) {
    setSome(!some);
    if (some) setWarned(false);
  }
  const publish = () =>
    void publishing.go().then((unready) => {
      if (!unready) return;
      // it may have been found out only by asking
      checks.retry();
      setWarned(true);
    });
  /* new edits to a problem nobody has approved go straight out; what changes how it stands is asked first */
  const asks = !publishing.blocking && (!live || published.approved);
  const publishWord = publishing.busy ? "publishing…" : live ? "publish edits" : published ? "publish again" : "publish";
  const panel = useRef<HTMLDivElement>(null);
  const [piece, setPiece] = useState<Piece>();
  const [target, setTarget] = useState<{ id: string } | null>(null);
  const pick = (section: string, test?: string, of?: Piece) => {
    setPiece(of);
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
    // the page may have moved on by itself, under somebody typing in what stays
    if (document.activeElement?.matches("input, textarea, [role=textbox]")) return;
    // a section that is one program is there to be written; the tests are a list, and may have several
    const code = tab === "tests" ? null : panel.current?.querySelector<HTMLElement>(CODE);
    (code ?? panel.current)?.focus({ preventScroll: true });
  }, [tab, view, target, piece]);

  return (
    <main className="lab-project">
      <PageBar
        back={viewing && published
          ? { href: `/problemset/${published.code}`, label: published.code.replace("AOJ-", "") }
          : { onClick: () => set({ project: null, tab: null, view: null }), label: "projects" }}
        end={
          <>
            <Warnings project={project} list={warnings} open={warned} onOpen={setWarned} onPick={pick} />
            <Segmented
              options={VIEWS}
              spots={{ preview: "lab-preview" }}
              value={view}
              label={(v) => (v === "build" ? (viewing ? "project" : "edit") : "preview")}
              onChange={(v) => {
                if (view === v) return;
                setPiece(undefined);
                setTarget(null);
                set({ view: v === "build" ? null : v });
              }}
            />
            {published && <PublishState project={{ ...project, published }} behind={behind} />}
            {own && !(checking && view === "build") && (
              <Spot name="publish">
                {asks ? (
                  <ConfirmButton
                    on={!live || behind}
                    disabled={publishing.busy ? "it is being published" : live && !behind && UNCHANGED}
                    question={live ? "Publish these edits?" : published ? `Publish ${published.code} again?` : "Publish this problem?"}
                    detail={live
                      ? "They replace the public version at once, and the problem goes back to awaiting review."
                      : "Anyone can open and solve it at once. It is marked unreviewed until an operator approves it."}
                    confirm={live ? "publish edits" : "publish"}
                    keep="not yet"
                    onConfirm={publish}
                  >
                    {publishWord}
                  </ConfirmButton>
                ) : (
                  <BarButton
                    on={!live || behind}
                    disabled={publishing.busy ? "it is being published" : live && !behind && UNCHANGED}
                    onClick={publish}
                  >
                    {publishWord}
                  </BarButton>
                )}
              </Spot>
            )}
          </>
        }
      >
        <h1 className="bar__name" {...spot(!viewing && "project-name")}>
          <EditableText
            label="Project name"
            value={project.name}
            maxLength={80}
            onChange={(name) => patchProject(project.id, { name })}
          />
        </h1>
        <span
          className="mono dim plain lab-save"
          role="status"
          data-error={typeof save === "object" || undefined}
          data-locked={viewing || undefined}
          {...tip(readOnlyWhy(project))}
        >
          {viewing ? (
            "Read only"
          ) : save === "saved" ? (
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

      {view === "preview" ? (
        <div ref={panel} tabIndex={-1} className="lab-preview" role="region" aria-label="Problem preview">
          <ProblemStatement
            problem={toProblem(project, published?.code ?? PREVIEW_CODE, project.owner, builds)}
            onEdit={viewing ? undefined : (section, of) => pick(section, undefined, of)}
          />
        </div>
      ) : (
        <div className="wsp" data-rail={rail ? "open" : "shut"} data-moved={moved || undefined}>
          <ProjectNav
            checks={checks}
            tab={tab}
            expanded={rail}
            onToggle={fold}
            onPick={pick}
            save={save}
            running={running}
          />
          <div className="tabs__panel" data-untold={viewing || undefined} ref={panel} tabIndex={-1} role="region" aria-label={checking ? "Checks" : TABS[index].label}>
            {checking ? (
              <ChecksTab project={project} checks={checks} publishing={publishing} behind={behind} onPublish={publish} onWarnings={() => setWarned(true)} />
            ) : tab === "tests" ? (
              <TestsTab project={project} target={target} />
            ) : (
              <Panel project={project} />
            )}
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
