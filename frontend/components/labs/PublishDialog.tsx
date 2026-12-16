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
}: {
  project: Stored;
  onClose: () => void;
  /** opens the section an issue names */
  onPick: (section: string) => void;
}) {
  const { tests, running } = useBuild(project.id);
  const [ready, setReady] = useState<Readiness | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    flush(project.id)
      .then(() => labs.readiness(project.id))
      .then((r) => live && setReady(r))
      .catch((e) => live && setError(reason(e)));
    return () => {
      live = false;
    };
  }, [project.id, running]);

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
  const samples = project.tests.filter((t) => t.sample).length;

  return (
    <Dialog
      title={code ? `Publish ${code} again` : "Publish"}
      note="it shows in the problemset at once, marked unreviewed until an operator approves it"
      onClose={onClose}
      foot={
        <>
          {error && <span className="mono acc plain dlg__stop">{error}</span>}
          <BarButton onClick={onClose}>cancel</BarButton>
          <BarButton on onClick={() => void go()} disabled={!ready?.ready || busy || running}>
            {busy ? "publishing…" : "publish"}
          </BarButton>
        </>
      }
    >
      {!ready ? (
        error ? null : <Loading label="Checking the project" />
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
          head="Before this can be published"
          onPick={(i) => {
            onPick(i.section);
            onClose();
          }}
        />
      )}
    </Dialog>
  );
}
