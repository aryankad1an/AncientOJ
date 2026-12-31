/**
 * The solution you are writing: its language, its text and where the text is
 * kept. What the judge says about it is `lib/runner`'s, so the pane imports
 * neither the storage nor the transport.
 */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { JUDGE, languageById, type Language } from "./content";
import { beforeOwner, draftKey, langKey, readStored, subscribeStored, useOwner, writeStored } from "./drafts";
import { JUDGED } from "./judge";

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
  const owner = useOwner();
  const remembered = useSyncExternalStore(
    subscribeStored,
    () => readStored(langKey()),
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
    const off = beforeOwner(flush);
    return () => {
      off();
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [problemCode, language, owner, flush]);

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
    writeStored(langKey(), id);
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
