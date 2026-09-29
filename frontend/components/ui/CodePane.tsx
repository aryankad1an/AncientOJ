"use client";

import type { ReactNode } from "react";
import { useCopy } from "@/lib/clipboard";

/** Literal text with a label and a copy button. Same frame as `.rt__code`. */
export function CodePane({
  label,
  text,
  meta,
  empty = "—",
  copy = true,
}: {
  label: string;
  text: string;
  meta?: ReactNode;
  /** shown instead of the body when `text` is empty */
  empty?: string;
  copy?: boolean;
}) {
  const { done, copy: onCopy } = useCopy(text);

  return (
    <div className="cpane">
      <div className="cpane__head mono dim">
        <span>{label}</span>
        {meta && <span className="cpane__meta">{meta}</span>}
        {copy && text !== "" && (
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
      <pre className="cpane__body">{text === "" ? empty : text}</pre>
    </div>
  );
}
