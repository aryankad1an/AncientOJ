// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
"use client";

import { RichText, Segmented, TextArea } from "../ui";
import { PROSE } from "@/lib/labs";
import { parseProse, type ProseMode } from "@/lib/prose";
import type { Resolve } from "@/lib/content";

const MODES = PROSE.map((m) => m.id) as ProseMode[];

/** A piece of the statement, beside the preview the problem page will print. */
export function ProseField({
  label,
  hint,
  mode,
  onMode,
  value,
  onChange,
  resolve,
  rows = 10,
  placeholder,
}: {
  label: string;
  hint?: string;
  mode: ProseMode;
  /** each piece is written in the language that suits it, so the switch is here */
  onMode: (mode: ProseMode) => void;
  value: string;
  onChange: (v: string) => void;
  /** without it, a picture named in the text is not found */
  resolve?: Resolve;
  rows?: number;
  placeholder?: string;
}) {
  const blocks = parseProse(value, mode, resolve);

  return (
    <section className="mdw" aria-label={label}>
      <header className="mdw__head">
        <span className="mono">{label}</span>
        {hint && <span className="mono dim plain mdw__hint">{hint}</span>}
        <span className="mdw__mode">
          <Segmented options={MODES} value={mode} onChange={onMode} />
        </span>
      </header>

      <div className="mdw__body">
        <label className="mdw__pane">
          <span className="mono dim">{mode}</span>
          <TextArea
            rows={rows}
            variant="mono"
            value={value}
            onChange={onChange}
            placeholder={placeholder}
          />
        </label>

        <div className="mdw__pane">
          <span className="mono dim">preview</span>
          <div className="mdw__prev">
            {blocks.length > 0 ? (
              <RichText blocks={blocks} />
            ) : (
              <p className="mono dim plain">Nothing typed yet — the preview follows the text.</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
