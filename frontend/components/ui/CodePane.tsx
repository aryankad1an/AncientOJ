"use client";

import type { CSSProperties } from "react";
import { useCopy } from "@/lib/clipboard";

/**
 * Literal text with a label and a copy button. Same frame as `.rt__code`.
 * `numbered` puts a quiet line number before each line, for input and output
 * read line by line; the numbers are drawn by CSS, so neither the copy button
 * nor a selection takes them along.
 */
export function CodePane({ label, text, empty = "—", numbered = false }: {
  label: string;
  text: string;
  empty?: string;
  numbered?: boolean;
}) {
  const { done, copy: onCopy } = useCopy(text);

  return (
    <div className="cpane">
      <div className="cpane__head mono dim">
        <span>{label}</span>
        {text !== "" && (
          <button
            type="button"
            className="cpane__copy"
            data-done={done || undefined}
            onClick={onCopy}
          >
            {/* the word is its own element so the confirmation can step up into place */}
            <span>{done ? "copied" : "copy"}</span>
          </button>
        )}
      </div>
      <pre className="cpane__body">
        {text === "" ? <span className="dim">{empty}</span> : numbered ? <Numbered text={text} /> : text}
      </pre>
    </div>
  );
}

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
