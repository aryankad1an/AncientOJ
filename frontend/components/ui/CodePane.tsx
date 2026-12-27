"use client";

import type { CSSProperties } from "react";
import { useCopy } from "@/lib/clipboard";
import { spot } from "./Spot";
import { tip } from "./Tip";

/**
 * Literal text with a label and a copy button. Same frame as `.rt__code`.
 * `numbered` puts a quiet line number before each line, for input and output
 * read line by line; the numbers are drawn by CSS, so neither the copy button
 * nor a selection takes them along. A test's file goes in a `DataPane`, which
 * cuts a long one short.
 */
export function CodePane({ label, text, copy = text, download, cut, empty = "—", numbered = false, inPage = false, error = false, at }: {
  label: string;
  text: string;
  /** what the copy button takes, where that is not what is shown; `null` for no button */
  copy?: string | null;
  /** the address of the whole file, or what saves it */
  download?: string | (() => void);
  /** the text is only a start: how much of what, said under it */
  cut?: string;
  empty?: string;
  numbered?: boolean;
  /** the wheel goes past it until it is clicked into, where many of them stand in a page */
  inPage?: boolean;
  /** what went wrong, standing where the text would have been */
  error?: boolean;
  /** the place a tip knows its copy button by */
  at?: string;
}) {
  const { done, copy: onCopy } = useCopy(copy ?? "");
  const save = { className: "cpane__save", ...tip(`download ${label}`, true), "aria-label": `download ${label}`, ...spot(!!cut && "download") };

  return (
    <div className="cpane" role="group" aria-label={label} data-cut={cut ? "" : undefined} data-error={error || undefined}>
      <div className="cpane__head mono dim">
        <span>{label}</span>
        {copy && (
          <button
            type="button"
            className="cpane__copy"
            data-done={done || undefined}
            onClick={onCopy}
            {...spot(at)}
          >
            {/* the word is its own element so the confirmation can step up into place */}
            <span>{done ? "copied" : "copy"}</span>
          </button>
        )}
        {typeof download === "string" ? (
          <a {...save} href={download} download>{SAVE}</a>
        ) : download && (
          <button {...save} type="button" onClick={download}>{SAVE}</button>
        )}
      </div>
      <pre className="cpane__body" data-in-page={inPage || undefined} tabIndex={inPage ? 0 : undefined}>
        {text === "" ? <span className="dim">{empty}</span> : numbered ? <Numbered text={text} /> : text}
      </pre>
      {cut && <p className="cpane__cut mono dim plain">{cut}</p>}
    </div>
  );
}

const SAVE = (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
    <path d="M8 2v8M4.5 7 8 10.5 11.5 7M2.5 13.5h11" />
  </svg>
);

/** One span per line, so CSS can count them. A final newline ends the last line; it does not start one. */
function Numbered({ text }: { text: string }) {
  const lines = (text.endsWith("\n") ? text.slice(0, -1) : text).split("\n");
  return (
    <span className="cpane__lines" style={{ "--digits": String(lines.length).length } as CSSProperties}>
      {lines.map((line, i) => (
        <span key={i} className="cpane__ln">{line}{i < lines.length - 1 && "\n"}</span>
      ))}
    </span>
  );
}
