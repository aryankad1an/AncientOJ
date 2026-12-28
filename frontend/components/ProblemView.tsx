"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { ProblemStatement } from "./ProblemStatement";
import { RateProblem } from "./RateProblem";
import { Workbench } from "./Workbench";
import { judgeStatus } from "./JudgeResults";
import { ResultsSheet } from "./ResultsSheet";
import { useJudgeRunner, type Action, type RunKind } from "@/lib/runner";
import { useSolutionDraft } from "@/lib/solution";
import { useMe, refreshSession, useSend } from "@/lib/session";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { graph } from "@/lib/graphql/client";
import { useRefresh } from "@/lib/refresh";
import { BarButton, ConfirmButton, PageBar, SplitPane, Spot, StaffLink, ToggleChip, VerdictMark, toast } from "./ui";
import type { FullProblem, PostLink } from "@/lib/content";

const wide = "(min-width: 1001px)";
function watchWidth(update: () => void) {
  const query = window.matchMedia(wide);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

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
  return <Visit key={problem.code + ":" + (me?.username ?? "")} problem={problem} posts={posts} handle={me?.username} />;
}

function Visit({ problem, posts, handle }: { problem: FullProblem; posts?: PostLink[]; handle?: string }) {
  const desktop = useSyncExternalStore(watchWidth, () => window.matchMedia(wide).matches, () => true);
  const [choice, setChoice] = useState<boolean | null>(null);
  const statementY = useRef<number | null>(null);
  const solving = choice ?? desktop;
  const short = problem.code.replace("AOJ-", "");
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
  const judge = useJudgeRunner(problem, handle, show);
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

  return (
    <main className="pv" style={{ "--results-height": open
      ? `calc((100dvh - var(--mast) - var(--pbar)) * ${height / 100})`
      : "44px" } as CSSProperties}>
      <PageBar
        back={{ href: "/problemset", label: "problemset" }}
        end={
          <>
            {!solving && latest && (
              <div className="pv__verdict">
                <BarButton title="Show my submissions" onClick={() => {
                  show("submit");
                  requestAnimationFrame(() => {
                    document.querySelector<HTMLElement>(".sheet .subs")?.focus({ preventScroll: true });
                  });
                }}>
                  <VerdictMark code={latest.verdict} full />
                  <span className="sr-only">Show my submissions for {problem.title}</span>
                </BarButton>
              </div>
            )}
            <ProjectLink code={problem.code} />
            <RateProblem problem={problem} />
            {!problem.withdrawn && <Approval key={problem.edition} problem={problem} />}
            <Spot name="editor-toggle">
              <ToggleChip on={solving} onChange={setSolving}>
                {solving ? (desktop ? "hide editor" : "statement") : "open editor"}
              </ToggleChip>
            </Spot>
          </>
        }
      >
        <span className="mono dim">{short}</span>
      </PageBar>

      <SplitPane
        open={solving}
        main={<ProblemStatement problem={problem} posts={posts} />}
        side={
          <Workbench problem={problem} judge={judge} solution={solution} signedIn={!!handle}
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
        signedIn={!!handle} reveal={revealId} problem={problem} />
    </main>
  );
}

/** An operator's way into any problem: the project behind it, to look at. */
function ProjectLink({ code }: { code: string }) {
  const operator = !!useMe()?.operator;
  const { data } = useQuery({
    queryKey: ["problem-project", code],
    queryFn: () => graph("problemProject", { code }),
    enabled: operator,
  });
  if (!operator || !data) return null;
  return (
    <Spot name="staff-project">
      <StaffLink href={`/labs?project=${data}`} title="only you, as an admin, can open the project behind this problem">
        project
      </StaffLink>
    </Spot>
  );
}

/** An operator's word on a problem: whether the problemset vouches for it. Nobody else sees it. */
function Approval({ problem }: { problem: FullProblem }) {
  const me = useMe();
  const refresh = useRefresh();
  const { busy, send } = useSend();
  // where the operator put it, until the page catches up; put back if that did not go through
  const [approved, setApproved] = useState(problem.approved !== false);
  if (!me?.operator) return null;
  const turn = (on: boolean) =>
    send(async () => {
      setApproved(on);
      try {
        const got = await api.approveProblem(problem.code, on, problem.edition);
        setApproved(got.approved !== false);
        toast(on ? "Approved: it is in the problemset" : "Back to unreviewed");
        refresh();
      } catch (e) {
        setApproved(!on);
        if (e instanceof ApiError && e.status === 409) refresh();
        toast(e instanceof Error ? e.message : "That did not go through");
        throw e;
      }
    });
  return (
    <Spot name="staff-approve">
      <ConfirmButton
        on={approved}
        title={approved ? "take the approval back" : "approve it for the problemset"}
        disabled={busy && "it is being saved"}
        question={approved ? "Take the approval back?" : "Approve this problem?"}
        detail={approved
          ? "It goes back to unreviewed. Anyone can still open and solve it."
          : "The problemset shows it to everyone, no longer marked unreviewed."}
        confirm={approved ? "unapprove" : "approve"}
        onConfirm={() => void turn(!approved)}
      >
        {approved ? "approved" : "approve"}
      </ConfirmButton>
    </Spot>
  );
}
