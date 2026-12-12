// TBD in other phases: Problemset. No page uses this yet; it is kept for when the section is built.
/**
 * The solution you are writing, and what the judge said about it. Two hooks, so
 * the pane imports neither the storage nor the transport.
 */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  JUDGE,
  LANGUAGES,
  languageById,
  type Language,
  type Sample,
  type VerdictCode,
} from "./content";
import { LANG_KEY, draftKey, readStored, subscribeStored, writeStored } from "./drafts";
import {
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
  /** put the template back */
  toTemplate: () => void;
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
    (remembered && LANGUAGES.some((l) => l.id === remembered)
      ? remembered
      : JUDGE.defaultLanguage);
  const language = useMemo(() => languageById(langId), [langId]);

  const [source, setSource] = useState(language.template);
  const [filename, setFilename] = useState<string | null>(null);

  /**
   * An upload lands here, not in `setSource`: it may also change the language,
   * and the effect below would overwrite the text with that language's draft.
   */
  const incoming = useRef<string | null>(null);

  /** Restore the draft for whichever language is showing, else its template. */
  useEffect(() => {
    if (incoming.current !== null) {
      setSource(incoming.current);
      incoming.current = null;
      return;
    }
    setSource(readStored(draftKey(problemCode, language.id)) ?? language.template);
    setFilename(null);
  }, [problemCode, language]);

  // debounced so a fast typist isn't writing to storage on every keystroke
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => writeStored(draftKey(problemCode, language.id), source),
      SAVE_AFTER,
    );
    return () => window.clearTimeout(timer.current);
  }, [source, problemCode, language.id]);

  const chooseLanguage = useCallback((id: string) => {
    setChosen(id);
    writeStored(LANG_KEY, id);
  }, []);

  const load = useCallback(
    (name: string, text: string, languageId: string) => {
      setFilename(name);
      if (languageId === language.id) setSource(text);
      else {
        incoming.current = text;
        chooseLanguage(languageId);
      }
    },
    [language.id, chooseLanguage],
  );

  const toTemplate = useCallback(() => {
    setSource(language.template);
    setFilename(null);
  }, [language.template]);

  return {
    language,
    chooseLanguage,
    source,
    setSource,
    filename,
    dirty: source.trim() !== "" && source !== language.template,
    toTemplate,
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
  /** the newest verdict there is: the last submission, else the last run */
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
  const [run, setRun] = useState<RunResult | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [error, setError] = useState<string | null>(null);

  /* State lands a render late, so a second press inside the same tick would
     still see `busy` as null. The gate is a ref, and the state is only what
     the bar draws. */
  const inFlight = useRef(false);

  const begin = useCallback((what: "run" | "submit", source: string) => {
    if (inFlight.current) return false;
    const bytes = new TextEncoder().encode(source).length;
    if (bytes > JUDGE.maxSourceBytes) {
      setError(`source is ${bytes} B — the limit is ${JUDGE.maxSourceBytes} B`);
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

  const failed = useCallback((e: unknown) => {
    setError(e instanceof Error ? e.message : "the judge could not be reached");
  }, []);

  const doRun = useCallback(
    async (source: string, languageId: string) => {
      if (!begin("run", source)) return;
      const req = { problem: problemCode, language: languageId, source };
      try {
        setRun(
          customInput === null
            ? await runSamples(req, samples)
            : await runCustom(req, customInput),
        );
      } catch (e) {
        failed(e);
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
        setSubmissions((all) => [s, ...all]);
      } catch (e) {
        failed(e);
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
    error,
    clearError: useCallback(() => setError(null), []),
    latest: submissions[0]?.verdict ?? run?.verdict ?? null,
    doRun,
    doSubmit,
  };
}
