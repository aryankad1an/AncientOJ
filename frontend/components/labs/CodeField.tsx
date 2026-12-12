// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
"use client";

import { useEffect } from "react";
import { BarButton, BarLink, CodeEditor, ConfirmButton, SelectField, useFileSource } from "../ui";
import { JUDGE, LANGUAGES, languageById, languageForFile } from "@/lib/content";
import { isStarter, starterOf, type Frame, type ProgramKind } from "@/lib/labs";
import { readStored, writeStored } from "@/lib/drafts";
import { helpFor } from "@/lib/help";

const LANG_IDS = LANGUAGES.map((l) => l.id);
const LANG_LABELS = Object.fromEntries(LANGUAGES.map((l) => [l.id, l.label]));

/** What is written stays with the language it was written in, and with the project. */
const cacheKey = (slot: string, lang: string) => `aoj:labs:code:${slot}:${lang}`;

type CodePatch = { lang?: string; code?: string };

/** A program kept with the project: one editor, and the language it is written in. */
export function CodeField({
  label,
  caption,
  hint,
  kind,
  slot,
  lang,
  code,
  frame,
  onRun,
  onChange,
}: {
  label: string;
  /** the field's own name, where no band above it says one */
  caption?: string;
  hint?: string;
  kind: ProgramKind;
  /** what this program is, for the per-language drafts it keeps */
  slot: string;
  lang: string;
  code: string;
  /** the signature the declared format asks for, when there is one */
  frame?: Frame;
  /** Cmd/Ctrl+Enter, where running it means something */
  onRun?: () => void;
  /** one patch, so the language and the code it belongs to never disagree */
  onChange: (patch: CodePatch) => void;
}) {
  const starter = starterOf(kind, lang, frame);
  const untouched = isStarter(kind, code);

  const write = (next: CodePatch) => {
    if (next.code !== undefined) writeStored(cacheKey(slot, next.lang ?? lang), next.code);
    onChange(next);
  };

  /* the validator's signature is the declared format's to name, so while the
     function is still the starter it follows what the format says. Nothing
     written is ever rewritten, and an emptied field stays empty. */
  useEffect(() => {
    if (frame && untouched && code.trim() !== "" && code !== starter) onChange({ code: starter });
  }, [frame, untouched, code, starter, onChange]);

  /* each language keeps its own draft, so switching is not a decision about
     what to keep — what was written in C++ is still there on the way back */
  const switchTo = (next: string) => {
    writeStored(cacheKey(slot, lang), code);
    write({ lang: next, code: readStored(cacheKey(slot, next)) ?? starterOf(kind, next) });
  };

  const file = useFileSource({
    maxBytes: JUDGE.maxSourceBytes,
    accept: LANGUAGES.flatMap((l) => l.extensions),
    onLoad: ({ name, text }) => write({ lang: languageForFile(name).id, code: text }),
  });

  return (
    <section className="fnc" aria-label={label}>
      <header className="fnc__head">
        {caption && <span className="mono dim">{caption}</span>}
        {hint && <span className="mono dim plain fnc__hint">{hint}</span>}
        <BarLink href={helpFor(kind)}>help</BarLink>
        <BarButton onClick={() => file.pick()} title="read a source file off disk">
          upload file
        </BarButton>
        <ConfirmButton
          disabled={untouched}
          onConfirm={() => write({ code: starter })}
          question="Start again?"
          detail="What is written here goes back to the starting point."
          confirm="reset"
        >
          reset
        </ConfirmButton>
        <span className="fnc__lang">
          <SelectField
            value={lang}
            options={LANG_IDS}
            labels={LANG_LABELS}
            allowNone={false}
            onChange={switchTo}
          />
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
