"use client";

import { useEffect, useState } from "react";
import { BarButton, DefList, Dialog, Loading, toast } from "../ui";
import { Verify } from "./Verify";
import { reason } from "@/lib/api";
import { checkerLabel } from "@/lib/labs";
import {
  flush,
  labs,
  publish,
  toChecker,
  useBuild,
  type Issue,
  type Readiness,
  type Stored,
} from "@/lib/projects";

/**
 * Publishing a project: what stands in the way, or what will be published
 * and the button that does it. A problem is shown at once, marked unreviewed
 * until an operator approves it.
 */
export function PublishDialog({
  project,
  onClose,
  onPick,
  reviewOnly = false,
}: {
  project: Stored;
  reviewOnly?: boolean;
  onClose: () => void;
  /** opens the section an issue names */
  onPick: (section: string, test?: string) => void;
}) {
  const { tests, running } = useBuild(project.id);
  const [ready, setReady] = useState<Readiness | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    flush(project.id)
      .then(() => labs.readiness(project.id))
      .then((r) => {
        if (!live) return;
        setReady(r);
        setError(null);
      })
      .catch((e) => {
        if (!live) return;
        setReady(null);
        setError(reason(e));
      });
    return () => {
      live = false;
    };
  }, [project.id, running, retry]);

  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      const code = await publish(project, tests, project.owner);
      toast(`Published as ${code}`);
      onClose();
    } catch (e) {
      setError(reason(e));
      setBusy(false);
    }
  };

  const code = project.published?.code;
  const live = !!code && !project.published?.withdrawn;
  const samples = project.tests.filter((t) => t.sample).length;

  return (
    <Dialog
      title={reviewOnly ? "Project checks" : live ? `Publish edits to ${code}` : code ? `Publish ${code} again` : "Publish"}
      note={
        reviewOnly
          ? "Select an issue to open the section that needs work."
          : !live
            ? "The problem is public at once, marked unreviewed until an operator approves it."
            : project.published?.approved
              ? "Your edits replace the public version at once, and the problem goes back to awaiting review."
              : "Your edits replace the public version at once."
      }
      onClose={onClose}
      foot={
        <>
          {error && <span className="mono acc plain dlg__stop">{error}</span>}
          {error && !ready && (
            <BarButton
              onClick={() => {
                setError(null);
                setRetry(retry + 1);
              }}
            >
              retry checks
            </BarButton>
          )}
          <BarButton onClick={onClose}>{reviewOnly ? "close" : "cancel"}</BarButton>
          {!reviewOnly && (
            <BarButton on onClick={() => void go()} disabled={!ready?.ready || busy || running}>
              {busy ? "publishing…" : "publish"}
            </BarButton>
          )}
        </>
      }
    >
      {!ready ? (
        error ? null : (
          <Loading label="Checking the project" />
        )
      ) : ready.ready && reviewOnly ? (
        <p role="status">All checks passed. The project is ready to publish.</p>
      ) : ready.ready ? (
        <DefList
          rows={[
            ["code", code ?? "the next free code"],
            ["title", project.meta.title],
            ["tests", `${project.tests.length}, ${samples} shown as samples`],
            ["checker", checkerLabel(toChecker(project))],
            ["limits", `${project.meta.timeMs} ms · ${project.meta.memoryMb} MB`],
          ]}
        />
      ) : (
        <Verify<Issue>
          issues={ready.issues}
          label="What stands in the way"
          head={`${ready.issues.length} ${ready.issues.length === 1 ? "issue" : "issues"} before publishing`}
          onPick={(i) => {
            const match = i.section === "tests" && /^test (\d+)$/.exec(i.where);
            onPick(i.section, match ? project.tests[Number(match[1]) - 1]?.id : undefined);
            onClose();
          }}
        />
      )}
    </Dialog>
  );
}
