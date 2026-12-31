"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ProblemStatement, type Piece } from "../ProblemStatement";
import { BarButton, ConfirmButton, EditableText, PageBar, ReadOnly, Segmented, Spot, TextButton, spot, tip, toast } from "../ui";
import { Clashes } from "./Clashes";
import { downloadCopy } from "./download";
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
  discard,
  flush,
  onBuildEnd,
  patchProject,
  readOnlyWhy,
  toProblem,
  useBuild,
  usePublish,
  useReadiness,
  foundIn,
  useSaving,
  type Level,
  type Stored,
} from "@/lib/projects";
import { usePhone } from "@/lib/media";
import { useUrlState } from "@/lib/urlstate";
import { readStored, writeStored } from "@/lib/drafts";

/** Whether the section list was left folded, kept between visits. */
const RAIL_KEY = "aoj:labs:rail";

const VIEWS = ["build", "preview"] as const;
const LEVELS = ["error", "warning"] as const;

/** `onPick` opens another section, or one piece of the statement in it. */
type Pick = (section: string, test?: string, of?: Piece) => void;
const PANELS: Record<string, (p: { project: Stored; onPick: Pick; piece?: Piece }) => ReactNode> = {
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
  const { save, kept, clashes, built } = useSaving(project.id);
  const { tests: builds, running } = useBuild(project.id, project.revision, built);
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
  const picking = clashes.some((c) => !c.pick);
  /* a save that fails says why on the page; one that waits for the setter to pick is only pointed at */
  const saveNow = useCallback(() => void flush(id).catch((e) => picking && toast(e.message, { error: true })), [id, picking]);
  const viewing = project.role === "viewer";
  useEffect(() => {
    if (viewing) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "s") return;
      e.preventDefault();
      if (!e.repeat) saveNow();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [viewing, saveNow]);
  const own = project.role === "owner";
  const published = project.published;
  const live = !!published && !published.withdrawn;
  const unsaved = save !== "saved";
  const behind = live && (published.edited || unsaved);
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
  const phone = usePhone();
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

  const findings = LEVELS.map((level) => (
    <Findings key={level} level={level} project={project} list={found.filter((f) => f.level === level)}
      open={listed === level} onOpen={(open) => setListed((was) => (open ? level : was === level ? null : was))} onPick={pick} />
  ));
  const state = published && <PublishState project={{ ...project, published }} behind={behind} />;
  const saving = (
    <span
      className="mono dim plain lab-save"
      role="status"
      data-error={typeof save === "object" || !kept || undefined}
      data-locked={viewing || undefined}
      {...tip(viewing ? readOnlyWhy(project) : unsaved && (kept
        ? "kept in this browser until you save"
        : "too much for this browser to keep: save before you leave"))}
    >
      {viewing ? "Read only" : save === "saved" ? "Saved" : save === "saving" ? "Saving…" : save !== "unsaved" ? "Not saved" : kept ? "Unsaved" : "Save soon"}
    </span>
  );
  const undo = !viewing && unsaved && save !== "saving" && (
    <ConfirmButton quiet align={phone ? "end" : "start"} question="Discard your unsaved edits?" detail="The project goes back to what was last saved."
      confirm="discard" onConfirm={() => discard(id)}>
      discard
    </ConfirmButton>
  );

  return (
    <main className="lab-project">
      <PageBar
        back={viewing && published
          ? { href: `/problemset/${published.code}`, label: published.code.replace("AOJ-", "") }
          : { onClick: () => set({ project: null, tab: null, view: null }), label: "projects" }}
        end={
          <>
            {!phone && findings}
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
            {phone && undo}
            {!viewing && (
              <Spot name={unsaved && "save"}>
                <BarButton accent={unsaved} busy={save === "saving"} onClick={saveNow} title="Ctrl+S, or ⌘S on a Mac"
                  disabled={save === "saving" ? "it is being saved" : !unsaved && "every edit is saved"}>
                  save
                </BarButton>
              </Spot>
            )}
            {!phone && state}
            {own && !(checking && view === "build") && (
              <Spot name="publish">
                <PublishButton published={published} publishing={publishing} behind={behind} second={unsaved} onPublish={publish} />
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
        {/* a phone says on the first line how the project stands, and has what can be done with it on the next */}
        {phone ? <>{saving}{findings}{state}</> : <span className="lab-saving">{saving}{undo}</span>}
      </PageBar>

      {typeof save === "object" && (
        <div className="strip" role="alert">
          <span className="mono acc plain">Your edits are not saved. {save.failed}</span>
          <TextButton onClick={() => downloadCopy(project)}>download my copy</TextButton>
        </div>
      )}
      {clashes.length > 0 && <Clashes project={project} clashes={clashes} />}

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
            project={project}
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
              <Panel project={project} onPick={pick} piece={piece} />
            )}
          </div>
        </div>
      )}
    </main>
  );
}
