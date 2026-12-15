"use client";

import { useCopy } from "@/lib/clipboard";

/** Literal text with a label and a copy button. Same frame as `.rt__code`. */
export function CodePane({ label, text, empty = "—" }: {
  label: string;
  text: string;
  empty?: string;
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
      <pre className="cpane__body">{text === "" ? <span className="dim">{empty}</span> : text}</pre>
    </div>
  );
}
