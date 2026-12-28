"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ProblemStatement, type Piece } from "../ProblemStatement";
import { EditableText, PageBar, ReadOnly, Segmented, Spot, TextButton, spot, tip, toast } from "../ui";
import { CODE } from "./CodeField";
import { CHECKS, ProjectNav } from "./ProjectNav";
import { PublishButton } from "./PublishButton";
import { PublishState } from "./PublishState";
import { Overview } from "./tabs/Overview";
import { focusPiece, StatementTab } from "./tabs/StatementTab";
import { FilesTab } from "./tabs/FilesTab";
import { FormatTab } from "./tabs/FormatTab";
import { SolutionTab } from "./tabs/SolutionTab";
import { TestsTab } from "./tabs/TestsTab";
import { CheckerTab } from "./tabs/CheckerTab";
import { ChecksTab } from "./tabs/ChecksTab";
import { ValidatorTab } from "./tabs/ValidatorTab";
import { Findings } from "./Findings";
import { TABS } from "@/lib/labs";
import {
  PREVIEW_CODE,
  buildTrouble,
  flush,
  mergeProject,
  onBuildEnd,
  patchProject,
  readOnlyWhy,
  toProblem,
  useBuild,
  usePublish,
  useReadiness,
  foundIn,
  useSaveState,
  type Level,
  type Stored,
} from "@/lib/projects";
import { useUrlState } from "@/lib/urlstate";
import { readStored, writeStored } from "@/lib/drafts";

/** Whether the section list was left folded, kept between visits. */
const RAIL_KEY = "aoj:labs:rail";

const VIEWS = ["build", "preview"] as const;
const LEVELS = ["error", "warning"] as const;

/** `onPick` opens another section, or one piece of the statement in it. */
type Pick = (section: string, test?: string, of?: Piece) => void;
const PANELS: Record<string, (p: { project: Stored; onPick: Pick }) => ReactNode> = {
  overview: Overview,
  statement: StatementTab,
  files: FilesTab,
  /* the declared input format is off for now: its section comes back with its tab in data/labs.json */
  format: FormatTab,
  solution: SolutionTab,
  validator: ValidatorTab,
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
  const publishing = usePublish(project, checks, builds, (text, error) => toast(text, { error }));
  const found = foundIn(checks.report, project.tests, builds);
  /** which list is open: of the errors, or of the warnings */
  const [listed, setListed] = useState<Level | null>(null);
  /* the last one put right takes its list with it: the next to turn up does not open it by itself */
  const [had, setHad] = useState({ error: false, warning: false });
  const has = { error: found.some((f) => f.level === "error"), warning: found.some((f) => f.level === "warning") };
  if (LEVELS.some((l) => had[l] !== has[l])) {
    setHad(has);
    if (listed && had[listed] && !has[listed]) setListed(null);
  }
  const publish = () =>
    void publishing.go().then((unready) => {
      if (!unready) return;
      // it may have been found out only by asking
      checks.retry();
      setListed("error");
    });
  const panel = useRef<HTMLDivElement>(null);
  const [piece, setPiece] = useState<Piece>();
  const [target, setTarget] = useState<{ id: string } | null>(null);
  const pick: Pick = (section, test, of) => {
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
            {LEVELS.map((level) => (
              <Findings key={level} level={level} project={project} list={found.filter((f) => f.level === level)}
                open={listed === level} onOpen={(open) => setListed((was) => (open ? level : was === level ? null : was))} onPick={pick} />
            ))}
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
                <PublishButton published={published} publishing={publishing} behind={behind} onPublish={publish} />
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
          ) : save.conflict ? (
            <TextButton onClick={() => void mergeProject(id).catch((e) => toast(e.message, { error: true }))}>
              merge changes
            </TextButton>
          ) : (
            <TextButton onClick={() => void flush(project.id).catch(() => {})}>retry save</TextButton>
          )}
        </span>
      </PageBar>

      {typeof save === "object" && (
        <div className="strip" role="alert">
          <span className="mono acc plain">Changes couldn’t be saved. {save.failed}</span>
          {save.conflict && (
            <TextButton onClick={() => {
              const link = document.createElement("a");
              link.href = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }));
              link.download = `project-${id}.json`;
              link.click();
              setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            }}>download my copy</TextButton>
          )}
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
              <ChecksTab project={project} checks={checks} publishing={publishing} behind={behind} onPublish={publish} onList={setListed} />
            ) : tab === "tests" ? (
              <TestsTab project={project} target={target} />
            ) : (
              <Panel project={project} onPick={pick} />
            )}
          </div>
        </div>
      )}
    </main>
  );
}
