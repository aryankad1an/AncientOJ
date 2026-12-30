"use client";

import { useRef, useState } from "react";
import { graph } from "./graphql/client";
import { ApiError, reason } from "./api";
import { JUDGE, type FullProblem } from "./content";
import { runCustom, runSamples, submitSolution, type RunResult } from "./judge";
import { setMe } from "./session";
import { useHistory } from "./submissions";

export type RunKind = "samples" | "custom";
export type Action = RunKind | "submit";
export type Runner = ReturnType<typeof useJudgeRunner>;
/** A private run, kept for this visit only. `stdin` is the reader's own input, on a custom one. */
export type Practice = RunResult & { at: string; language: string; stdin?: string };

export function useJudgeRunner(problem: FullProblem, handle: string | undefined, show: (action: Action) => void) {
  const history = useHistory(handle, problem.code);
  const [runs, setRuns] = useState<Partial<Record<RunKind, Practice>>>({});
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState<Action | null>(null);
  const [completed, setCompleted] = useState<Action>();
  const [error, setError] = useState<{ action: Action; message: string }>();
  const [uncertain, setUncertain] = useState<string>();
  const inFlight = useRef(false);
  /** why the judge does not take this problem at all */
  const unjudged = problem.withdrawn ? "this problem has been withdrawn"
    : problem.waiting && problem.approved === false ? "this version is judged once it is approved"
    : problem.judgeable === false && "this problem's checker is not on the judge yet";
  const noSamples = !problem.samples.length;
  /** why an action cannot be taken now, or nothing if it can */
  const refusal = (action: Action) => unjudged
    || (busy && (busy === "submit" ? "wait for your submission to be judged" : "wait for the run to finish"))
    || (action === "samples" && noSamples && "this problem has no samples")
    || (action === "submit" && !!uncertain && "your last submission may have been saved: check history first");

  const confirm = async (id: string) => {
    setUncertain(id);
    setBusy("submit");
    setError(undefined);
    try {
      const saved = await graph("submissionByRequest", { requestId: id });
      await history.publish(saved);
      setCompleted("submit");
      setUncertain(undefined);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setMe(null);
      const refreshed = await history.query.refetch();
      const missing = e instanceof ApiError && e.status === 404 && refreshed.isSuccess;
      if (missing) setUncertain(undefined);
      setError({ action: "submit", message: missing
        ? "Submission hasn’t been saved. Check history before submitting again."
        : "Couldn’t confirm this submission." });
    } finally {
      setBusy(null);
    }
  };

  const send = async (action: Action, source: string, language: string) => {
    if (inFlight.current || refusal(action)) return;
    show(action);
    setError(undefined);
    if (!handle) return;
    const bytes = new TextEncoder().encode(source).length;
    if (bytes > JUDGE.maxSourceBytes) {
      setError({ action, message: `source is ${bytes} B — the limit is ${JUDGE.maxSourceBytes} B` });
      return;
    }
    inFlight.current = true;
    setBusy(action);
    const request = { problem: problem.code, source, language };
    let id: string | undefined;
    try {
      if (action === "submit") {
        id = crypto.randomUUID();
        const saved = await submitSolution(request, id);
        await history.publish(saved);
      } else {
        const at = new Date().toISOString();
        const result = action === "custom"
          ? await runCustom(request, custom) : await runSamples(request, problem.samples);
        const stdin = action === "custom" ? custom : undefined;
        setRuns(previous => ({ ...previous, [action]: { ...result, at, language, stdin } }));
      }
      setCompleted(action);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setMe(null);
      else if (id && e instanceof ApiError && [0, 500, 502, 504].includes(e.status)) await confirm(id);
      else setError({ action, message: reason(e) });
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  };

  return {
    history, runs, custom, setCustom, send, unjudged, refusal, noSamples,
    busy, completed, error, clearError: () => setError(undefined), uncertain,
    check: () => uncertain && confirm(uncertain),
  };
}
