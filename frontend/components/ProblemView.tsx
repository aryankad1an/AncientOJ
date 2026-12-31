"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Approval } from "./Approvals";
import { ProblemStatement } from "./ProblemStatement";
import { StaffMenu, useProjectOf } from "./StaffMenu";
import { Workbench } from "./Workbench";
import { judgeStatus } from "./JudgeResults";
import { ResultsSheet } from "./ResultsSheet";
import { useJudgeRunner, type Action, type RunKind } from "@/lib/runner";
import { useMedia, usePhone } from "@/lib/media";
import { useSolutionDraft } from "@/lib/solution";
import { useMe, refreshSession } from "@/lib/session";
import { BarButton, PageBar, Segmented, SplitPane, Spot, StaffLink, ToggleChip, VerdictMark, spot } from "./ui";
import { problemHref, problemNo, waitingHref, type FullProblem, type PostLink } from "@/lib/content";

/** The versions of a problem that its setters and operators have beside one another. */
const VERSIONS = ["approved", "waiting"] as const;

/** The problem page. The editor is a pane beside the statement, and can be sent away. */
export function ProblemView({ problem, posts }: { problem: FullProblem; posts?: PostLink[] }) {
  const me = useMe();
  useEffect(() => {
    const resume = () => {
      if (!document.hidden) void refreshSession();
    };
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);
  return <Visit key={problem.code + ":" + (me?.username ?? "")} problem={problem} posts={posts} handle={me === undefined ? undefined : me?.username ?? null} />;
}

/** `handle` is null for nobody, and undefined until the API has said who is here. */
function Visit({ problem, posts, handle }: { problem: FullProblem; posts?: PostLink[]; handle: string | null | undefined }) {
  const signedIn = handle === undefined ? undefined : handle !== null;
  const desktop = useMedia("(min-width: 1001px)");
  const phone = usePhone();
  const [choice, setChoice] = useState<boolean | null>(null);
  const statementY = useRef<number | null>(null);
  const solving = choice ?? desktop;
  const solution = useSolutionDraft(problem.code);
  const [open, setOpen] = useState(false);
  const [height, setHeight] = useState(48);
  // runs show under the code, and give way to the submissions while those are open
  const [panel, setPanel] = useState<RunKind | null>(null);
  const [revealId, setRevealId] = useState(0);
  const opener = useRef<HTMLElement | null>(null);

  const show = (action: Action) => {
    if (action !== "submit") {
      setPanel(action);
      setOpen(false);
      return;
    }
    opener.current = document.activeElement as HTMLElement | null;
    setOpen(true);
    setRevealId(n => n + 1);
  };
  const judge = useJudgeRunner(problem, handle ?? undefined, show);
  const latest = judge.history.items[0];
  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => {
      const target = opener.current;
      if (target?.isConnected && !target.closest("[hidden], [inert]")) target.focus({ preventScroll: true });
      else document.querySelector<HTMLElement>(".pv .wb__status")?.focus({ preventScroll: true });
    });
  }, []);

  const setSolving = useCallback((open: boolean) => {
    if (!desktop && open && !solving) statementY.current = window.scrollY;
    setChoice(open);
  }, [desktop, solving]);
  const reveal = useCallback(() => setSolving(true), [setSolving]);

  // Return to the paragraph the reader was on when they switched to code.
  useLayoutEffect(() => {
    if (!solving && statementY.current !== null) {
      if (!desktop) window.scrollTo(0, statementY.current);
      statementY.current = null;
    }
  }, [desktop, solving]);

  // the editor swallows nearly every key, so the shortcut lives on the page
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (solving || open) && !e.defaultPrevented) {
        if (e.target instanceof HTMLTextAreaElement || document.querySelector(".wb .pop__panel")) return;
        if (open) close();
        else setSolving(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [solving, setSolving, open, close]);

  // what only its setters and operators have; a phone has no room for it in the bar
  const staff = (
    <>
      {problem.waiting && (
        <Segmented options={VERSIONS} value={problem.approved === false ? "waiting" : "approved"}
          spots={{ waiting: "version" }}
          href={(v) => (v === "waiting" ? waitingHref : problemHref)(problem.code)} />
      )}
      <ProjectLink code={problem.code} />
      {!problem.withdrawn && <Approval key={problem.edition} problem={problem} />}
    </>
  );

  return (
    <main className="pv" data-reading={!solving || undefined} style={{ "--results-height": open
      ? `calc((100dvh - var(--mast) - var(--pbar) - var(--dock)) * ${height / 100})`
      : "var(--shut)" } as CSSProperties}>
      <PageBar
        back={{ href: "/problemset", label: "problemset" }}
        end={
          <>
            {phone && <StaffMenu key={problem.edition} problem={problem} />}
            {/* a phone has the results here, and not along the foot, while the statement is read;
                anywhere wider this is only the latest verdict */}
            {!solving && (
              <div className="pv__verdict" data-none={!latest || undefined}>
                <BarButton title="Show my submissions" expanded={open} onClick={() => {
                  if (open) return close();
                  show("submit");
                  requestAnimationFrame(() => {
                    document.querySelector<HTMLElement>(".sheet .subs")?.focus({ preventScroll: true });
                  });
                }}>
                  <span className="pv__word" {...spot("results")}>results</span>
                  {latest && <VerdictMark code={latest.verdict} full />}
                  <span className="sr-only">Show my submissions for {problem.title}</span>
                </BarButton>
              </div>
            )}
            {!phone && staff}
            <Spot name="editor-toggle">
              <ToggleChip on={solving} onChange={setSolving}>
                {solving ? (desktop ? "hide editor" : "statement") : "open editor"}
              </ToggleChip>
            </Spot>
          </>
        }
      >
        <span className="mono dim">{problemNo(problem.code)}</span>
      </PageBar>

      <SplitPane
        open={solving}
        main={<ProblemStatement problem={problem} posts={posts} />}
        side={
          <Workbench problem={problem} judge={judge} solution={solution} signedIn={signedIn}
            panel={open ? null : panel}
            onPanel={next => {
              setPanel(next);
              if (next) setOpen(false);
            }}
            onFileLoaded={reveal} />
        }
      />
      <span className="sr-only" role="status" aria-atomic="true">{judgeStatus(judge)}</span>
      <ResultsSheet open={open} onHeight={setHeight} onClose={close}
        onOpen={() => { opener.current = null; setOpen(true); }} judge={judge}
        signedIn={signedIn} reveal={revealId} problem={problem} />
    </main>
  );
}

/** An operator's way into any problem: the project behind it, to look at. */
function ProjectLink({ code }: { code: string }) {
  const project = useProjectOf(code);
  if (!project) return null;
  return (
    <Spot name="staff-project">
      <StaffLink href={`/labs?project=${project}`} title="only you, as an admin, can open the project behind this problem">
        project
      </StaffLink>
    </Spot>
  );
}
