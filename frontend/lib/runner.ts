/** Sending a solution to the judge, and what it said: the pane's verdicts, apart from its text. */
"use client";

import { useCallback, useRef, useState } from "react";
import { JUDGE, type Sample, type VerdictCode } from "./content";
import { runCustom, runSamples, submitSolution, type RunResult, type Submission } from "./judge";

export type Runner = {
  /** what is in flight, or null */
  busy: "run" | "submit" | null;
  run: RunResult | null;
  submissions: Submission[];
  error: string | null;
  /** the error is about the source; putting the source back should retire it */
  clearError: () => void;
  action: "run" | "submit";
  latest: VerdictCode | null;
  doRun: (source: string, languageId: string) => Promise<void>;
  doSubmit: (source: string, languageId: string) => Promise<void>;
};

/**
 * Sending a solution to the judge. Both calls take source and language
 * explicitly: an upload changes both and acts immediately, and state would
 * still hold the previous render's.
 */
export function useJudgeRunner({
  problemCode,
  samples,
  customInput,
}: {
  problemCode: string;
  samples: Sample[];
  /** the reader's own input, or null to run against the samples */
  customInput: string | null;
}): Runner {
  const [busy, setBusy] = useState<"run" | "submit" | null>(null);
  const [completed, setCompleted] = useState<Runner["action"]>("run");
  const [run, setRun] = useState<RunResult | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [error, setError] = useState<{ action: Runner["action"]; message: string } | null>(null);

  /* State lands a render late, so a second press inside the same tick would
     still see `busy` as null. The gate is a ref, and the state is only what
     the bar draws. */
  const inFlight = useRef(false);

  const begin = useCallback((what: "run" | "submit", source: string) => {
    if (inFlight.current) return false;
    const bytes = new TextEncoder().encode(source).length;
    if (bytes > JUDGE.maxSourceBytes) {
      setError({ action: what, message: `source is ${bytes} B — the limit is ${JUDGE.maxSourceBytes} B` });
      return false;
    }
    setError(null);
    inFlight.current = true;
    setBusy(what);
    return true;
  }, []);

  const end = useCallback(() => {
    inFlight.current = false;
    setBusy(null);
  }, []);

  const failed = useCallback((action: Runner["action"], e: unknown) => {
    setError({ action, message: e instanceof Error ? e.message : "the judge could not be reached" });
  }, []);

  const doRun = useCallback(
    async (source: string, languageId: string) => {
      if (!begin("run", source)) return;
      const req = { problem: problemCode, language: languageId, source };
      try {
        const result = customInput === null
          ? await runSamples(req, samples)
          : await runCustom(req, customInput);
        setCompleted("run");
        setRun({ ...result, custom: customInput !== null, language: languageId });
      } catch (e) {
        failed("run", e);
      } finally {
        end();
      }
    },
    [begin, end, failed, problemCode, samples, customInput],
  );

  const doSubmit = useCallback(
    async (source: string, languageId: string) => {
      if (!begin("submit", source)) return;
      try {
        const s = await submitSolution({ problem: problemCode, language: languageId, source });
        setCompleted("submit");
        setSubmissions((all) => [s, ...all]);
      } catch (e) {
        failed("submit", e);
      } finally {
        end();
      }
    },
    [begin, end, failed, problemCode],
  );

  return {
    busy,
    run,
    submissions,
    error: error?.message ?? null,
    clearError: useCallback(() => setError(null), []),
    action: busy ?? error?.action ?? completed,
    latest: error || busy ? null : (completed === "run" ? run : submissions[0])?.verdict ?? null,
    doRun,
    doSubmit,
  };
}
