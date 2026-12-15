/**
 * The solution you are writing, and what the judge said about it. Two hooks, so
 * the pane imports neither the storage nor the transport.
 */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  JUDGE,
  languageById,
  type Language,
  type Sample,
  type VerdictCode,
} from "./content";
import { LANG_KEY, draftKey, readStored, subscribeStored, writeStored } from "./drafts";
import {
  JUDGED,
  runCustom,
  runSamples,
  submitSolution,
  type RunResult,
  type Submission,
} from "./judge";

/** How long a typist may pause before the draft is written to storage. */
const SAVE_AFTER = 400;

export type Solution = {
  language: Language;
  chooseLanguage: (id: string) => void;
  source: string;
  setSource: (v: string) => void;
  /** the name of the file this text came off disk as, until it is edited away */
  filename: string | null;
  /** true once the text differs from the language's own template */
  dirty: boolean;
  applyTemplate: (text: string) => void;
  /** text arrived from a file, possibly in another language than the one showing */
  load: (name: string, text: string, languageId: string) => void;
};

/**
 * The editable solution for one problem. The last language is read through the
 * store rather than in an effect: the server renders the default and the client
 * corrects it during hydration.
 */
export function useSolutionDraft(problemCode: string): Solution {
  const remembered = useSyncExternalStore(
    subscribeStored,
    () => readStored(LANG_KEY),
    () => null,
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const langId =
    chosen ??
    (remembered && JUDGED.includes(remembered)
      ? remembered
      : JUDGE.defaultLanguage);
  const language = useMemo(() => languageById(langId), [langId]);

  const [source, showSource] = useState(language.template);
  const [filename, setFilename] = useState<string | null>(null);

  const incoming = useRef<{ name: string; text: string } | null>(null);

  // Only edits schedule writes. Switching drafts or leaving before the debounce
  // expires must flush the old key, never overwrite the next draft with it.
  const pending = useRef<{ key: string; value: string; timer: number } | null>(null);
  const flush = useCallback(() => {
    const edit = pending.current;
    if (!edit) return;
    window.clearTimeout(edit.timer);
    writeStored(edit.key, edit.value);
    pending.current = null;
  }, []);

  useEffect(() => {
    const file = incoming.current;
    incoming.current = null;
    showSource(file?.text ?? readStored(draftKey(problemCode, language.id)) ?? language.template);
    setFilename(file?.name ?? null);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [problemCode, language, flush]);

  const setSource = useCallback((value: string) => {
    showSource(value);
    window.clearTimeout(pending.current?.timer);
    pending.current = {
      key: draftKey(problemCode, language.id), value, timer: window.setTimeout(flush, SAVE_AFTER),
    };
  }, [problemCode, language.id, flush]);

  const chooseLanguage = useCallback((id: string) => {
    flush();
    setChosen(id);
    writeStored(LANG_KEY, id);
  }, [flush]);

  const load = useCallback(
    (name: string, text: string, languageId: string) => {
      if (languageId !== language.id) incoming.current = { name, text };
      chooseLanguage(languageId);
      writeStored(draftKey(problemCode, languageId), text);
      showSource(text);
      setFilename(name);
    },
    [problemCode, chooseLanguage, language.id],
  );

  const applyTemplate = useCallback((text: string) => {
    setSource(text);
    setFilename(null);
  }, [setSource]);

  return {
    language,
    chooseLanguage,
    source,
    setSource,
    filename,
    dirty: source.trim() !== "" && source !== language.template,
    applyTemplate,
    load,
  };
}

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
