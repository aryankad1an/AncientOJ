"use client";

import { useEffect, type ReactNode } from "react";
import { CodeEditor, ConfirmButton, SelectField, Spot, TextButton, useFileSource, useReadOnly } from "../ui";
import { JUDGE, LANGUAGES, languageById, languageForFile } from "@/lib/content";
import { isStarter, isWritten, readyCode, readyOf, starterOf, type Frame, type ProgramKind } from "@/lib/labs";
import { useKept } from "@/lib/templates";
import { LabTemplates } from "./LabTemplates";
import { readStored, writeStored } from "@/lib/drafts";

const LANG_IDS = LANGUAGES.map((l) => l.id);
const LANG_LABELS = Object.fromEntries(LANGUAGES.map((l) => [l.id, l.label]));

/** An editor of a program that can be written in, wherever it stands on the page. */
export const CODE = ".fnc__edit [role=textbox]:not([aria-readonly])";

/** What is written stays with the language it was written in, and with the project. */
const cacheKey = (slot: string, lang: string) => `aoj:labs:code:${slot}:${lang}`;

type CodePatch = { lang?: string; code?: string };

/** A program kept with the project: one editor, and the language it is written in. */
export function CodeField({
  label,
  lead,
  hint,
  kind,
  slot,
  lang,
  code,
  frame,
  templates = false,
  onRun,
  actions,
  autoFocus = false,
  pane = false,
  onChange,
}: {
  label: string;
  /** what stands at the head of the field's one row of controls */
  lead?: ReactNode;
  hint?: string;
  kind: ProgramKind;
  /** what this program is, for the per-language drafts it keeps */
  slot: string;
  lang: string;
  code: string;
  /** what it starts from, where that is not the kind's own frame */
  frame?: Frame;
  /** offers the templates of this kind, the default ones and those of the setter's account */
  templates?: boolean;
  /** Cmd/Ctrl+Enter, where running it means something */
  onRun?: () => void;
  /** what is done with the program, at the end of the row */
  actions?: ReactNode;
  /** the caret goes to the editor as it appears, where whoever asked for it can write */
  autoFocus?: boolean;
  /** it fills a pane of its own, so the wheel over it is always the code's and never the page's */
  pane?: boolean;
  /** one patch, so the language and the code it belongs to never disagree */
  onChange: (patch: CodePatch) => void;
}) {
  const starter = starterOf(kind, lang, frame);
  const untouched = isStarter(kind, code);
  const locked = useReadOnly();
  const ready = templates && kind !== "solution" ? kind : null;
  const own = useKept("labs", !!ready && !locked);

  const write = (next: CodePatch) => {
    if (next.code !== undefined) writeStored(cacheKey(slot, next.lang ?? lang), next.code);
    onChange(next);
  };

  /* while the function is still a starter it follows the frame. Nothing written
     is ever rewritten, and an emptied field stays empty. */
  useEffect(() => {
    if (!locked && frame && untouched && code.trim() !== "" && code !== starter) onChange({ code: starter });
  }, [locked, frame, untouched, code, starter, onChange]);

  /* each language keeps its own draft, so switching is not a decision about
     what to keep — what was written in C++ is still there on the way back.
     A default template nobody has touched is the same one in the next */
  const switchTo = (next: string) => {
    writeStored(cacheKey(slot, lang), code);
    // a starter nobody has written in is no draft, and may be from before the one of today
    const draft = readStored(cacheKey(slot, next));
    const kept = draft !== null && !isStarter(kind, draft) ? draft : null;
    const same = ready && readyOf(ready, lang, code);
    write({
      lang: next,
      code: same && !isWritten(ready, next, kept ?? "", own ?? []) ? readyCode(ready, same, next) : (kept ?? starterOf(kind, next)),
    });
  };

  const file = useFileSource({
    maxBytes: JUDGE.maxSourceBytes,
    accept: LANGUAGES.flatMap((l) => l.extensions),
    onLoad: ({ name, text }) => write({ lang: languageForFile(name).id, code: text }),
  });

  return (
    <section className="fnc" aria-label={label}>
      <header className="fnc__head">
        {lead}
        {hint && <span className="mono dim plain fnc__hint">{hint}</span>}
        <span className="fnc__acts">
          {ready && (
            <Spot name="lab-templates">
              <LabTemplates
                kind={ready}
                lang={lang}
                code={code}
                draft={(of) => (of === lang ? code : (readStored(cacheKey(slot, of)) ?? ""))}
                onPick={(next) => {
                  writeStored(cacheKey(slot, lang), code);
                  write(next);
                }}
              />
            </Spot>
          )}
          <TextButton disabled={locked} onClick={() => file.pick()}>upload file</TextButton>
          <ConfirmButton
            quiet
            disabled={code === starter && "this is the starting point already"}
            onConfirm={() => write({ code: starter })}
            question="Start again?"
            detail="What is written here goes back to the starting point."
            confirm="reset"
          >
            reset
          </ConfirmButton>
          <Spot name="code-language">
            <SelectField
              value={lang}
              options={LANG_IDS}
              labels={LANG_LABELS}
              allowNone={false}
              disabled={locked}
              onChange={switchTo}
            />
          </Spot>
          {actions}
        </span>
      </header>

      <div className="fnc__file">
        <div className="fnc__edit">
          <CodeEditor
            value={code}
            onChange={(next) => write({ code: next })}
            onRun={onRun}
            language={languageById(lang)}
            ariaLabel={label}
            inPage={!pane}
            autoFocus={autoFocus && !locked}
          />
        </div>
      </div>

      {file.error && (
        <div className="strip">
          <span className="mono acc">{file.error}</span>
        </div>
      )}
      {file.input}
    </section>
  );
}
