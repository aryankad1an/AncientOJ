"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ProblemStatement } from "./ProblemStatement";
import {
  BarLink,
  ConfirmButton,
  Disclosure,
  Feed,
  FeedEmpty,
  FeedFailed,
  FeedRowExpandable,
  Loading,
  Pagination,
  ReviewMark,
  Spot,
  UserLink,
  When,
  toast,
} from "./ui";
import { api, statusOf, type Waiting } from "@/lib/api";
import { problemHref, problemNo, waitingHref, type FullProblem } from "@/lib/content";
import { graph } from "@/lib/graphql/client";
import { refreshUnread } from "@/lib/inbox";
import { useRefresh } from "@/lib/refresh";
import { useMe, useSend } from "@/lib/session";
import { useEver, useUnfolded } from "@/lib/unfold";

type Judged = Pick<FullProblem, "code" | "edition" | "approved" | "waiting">;

/** An operator's word on a problem, or on the version of it that is shown: what it is, and what turning it asks. */
export function useApproval(problem: Judged, onApproved?: () => void) {
  const refresh = useRefresh();
  const { busy, send } = useSend();
  // where the operator put it, until the page catches up; put back if that did not go through
  const [approved, setApproved] = useState(problem.approved !== false);
  /** it is there already, as it was before */
  const newer = problem.waiting && problem.approved === false;
  const turn = () =>
    send(async () => {
      const on = !approved;
      setApproved(on);
      try {
        const got = await api.approveProblem(problem.code, on, problem.edition);
        setApproved(got.approved !== false);
        toast(on ? "Approved: it is in the problemset" : "Out of the problemset until it is approved again");
        if (on) onApproved?.();
        refreshUnread();
        refresh();
      } catch (e) {
        setApproved(!on);
        if (statusOf(e) === 409) refresh();
        toast(e instanceof Error ? e.message : "That did not go through", { error: true });
        throw e;
      }
    });
  return {
    approved,
    turn,
    refused: busy && "it is being saved",
    title: approved ? "take the approval back" : "approve it for the problemset",
    ask: {
      question: approved ? "Take the approval back?" : newer ? "Approve this version?" : "Approve this problem?",
      detail: approved
        ? "It leaves the problemset. Only its setters and admins see it until it is approved again."
        : newer
          ? "It takes the place of the version in the problemset at once."
          : "The problemset shows it to everyone, to open and solve.",
      confirm: approved ? "unapprove" : "approve",
    },
  };
}

/** Whether a problem is in the problemset, for an operator to turn. */
export function Approval({ problem, onApproved }: {
  problem: Judged;
  /** it went through, before the page is fetched again */
  onApproved?: () => void;
}) {
  const me = useMe();
  const { approved, turn, refused, title, ask } = useApproval(problem, onApproved);
  if (!me?.operator) return null;
  return (
    <Spot name="staff-approve">
      <ConfirmButton on={approved} title={title} disabled={refused} {...ask} onConfirm={turn}>
        {approved ? "approved" : "approve"}
      </ConfirmButton>
    </Spot>
  );
}

/** One problem that waits: whose it is, and the way to approve it. It opens in place onto its page. */
function WaitingRow({ waiting: w }: { waiting: Waiting }) {
  const [open, setOpen] = useState(false);
  // once opened it stays, so what was fetched survives the fold
  const seen = useEver(open);
  const { data, isError, refetch } = useQuery({
    queryKey: ["approval", w.code, w.edition],
    queryFn: () => graph("problem", { code: w.code, waiting: true }),
    enabled: seen,
  });
  const unfolded = useUnfolded(open, !!data || isError);
  // approved: gone at once, not when the list fetched again without it arrives
  const [gone, setGone] = useState(false);
  if (gone) return null;

  return (
    <FeedRowExpandable
      className="row--approval"
      open={open}
      onToggle={() => setOpen((o) => !o)}
      lead={problemNo(w.code)}
      title={w.title}
      sub={
        <>
          <UserLink handle={w.author} /> — <When iso={w.date} /> — {open ? "click to close" : "click to read"}
          <ReviewMark kind={w.newer ? "newer" : "waiting"} />
        </>
      }
      right={
        <Approval problem={{ code: w.code, edition: w.edition, approved: false, waiting: w.newer }}
          onApproved={() => setGone(true)} />
      }
    >
      <Disclosure open={unfolded}>
        {data ? (
          <>
            <ProblemStatement problem={data} />
            <div className="post__acts">
              <BarLink href={(w.newer ? waitingHref : problemHref)(w.code)}>open the problem</BarLink>
            </div>
          </>
        ) : isError ? (
          <FeedFailed onRetry={refetch}>The problem could not be fetched.</FeedFailed>
        ) : (
          seen && <Loading label="Opening" />
        )}
      </Disclosure>
    </FeedRowExpandable>
  );
}

/** What waits for an operator, the longest waiting first. A version published since is another row. */
export function ApprovalsView({ waiting, page = 1, pages = 1 }: { waiting: Waiting[]; page?: number; pages?: number }) {
  const router = useRouter();
  useEffect(() => {
    refreshUnread();
  }, []);
  return (
    <Feed>
      {waiting.map((w) => <WaitingRow key={`${w.code}:${w.edition}`} waiting={w} />)}
      <Pagination page={page} pages={pages} onPage={p => router.push(`/inbox/approvals?page=${p}`, { scroll: false })} />
      {waiting.length === 0 && (
        <FeedEmpty>Nothing waits for you. A problem published from Labs shows here until it is approved.</FeedEmpty>
      )}
    </Feed>
  );
}
