"use client";

import { useState } from "react";
import { CodePane, CollapseButton, Disclosure, VerdictMark } from "./ui";
import { ms, type Language } from "@/lib/content";
import { CUSTOM, type CaseResult, type RunResult, type Submission } from "@/lib/judge";

/** The judge reports memory in kB; a solution's footprint reads better in MB. */
const mb = (n: number) => `${(n / 1024).toFixed(1)} MB`;

/** One case of a sample run: a line always, the detail on demand. */
function CaseRow({ c, index }: { c: CaseResult; index: number }) {
  const [open, setOpen] = useState(c.verdict !== "AC");
  const hasDetail =
    c.input !== undefined || c.output !== undefined || Boolean(c.message);

  const toggle = () => hasDetail && setOpen((o) => !o);

  return (
    <div className="case" data-open={open || undefined}>
      {/* the whole line is the target, not just the chevron */}
      <div
        className="case__line"
        data-live={hasDetail || undefined}
        role={hasDetail ? "button" : undefined}
        tabIndex={hasDetail ? 0 : undefined}
        aria-expanded={hasDetail ? open : undefined}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle();
          }
        }}
      >
        <span className="mono dim">#{index}</span>
        <VerdictMark code={c.verdict} full />
        <span className="mono dim case__nums">
          {ms(c.ms)} · {mb(c.memoryKb)}
        </span>
        {hasDetail && (
          <CollapseButton open={open} onToggle={toggle} label={`case ${index}`} />
        )}
      </div>

      {/* the site's one expand/collapse, so this folds like everything else */}
      <Disclosure open={open && hasDetail}>
        <div className="case__detail">
          {c.message && <p className="mono case__msg">{c.message}</p>}
          <div className="case__io">
            {c.input !== undefined && <CodePane label="input" text={c.input} />}
            {c.expected !== undefined && <CodePane label="expected" text={c.expected} />}
            {c.output !== undefined && (
              <CodePane label="your output" text={c.output} />
            )}
          </div>
        </div>
      </Disclosure>
    </div>
  );
}

export function JudgeResults({
  run,
  submissions,
  busy,
  error,
  language,
}: {
  run: RunResult | null;
  submissions: Submission[];
  busy: "run" | "submit" | null;
  error: string | null;
  language: Language;
}) {
  const idle = !run && submissions.length === 0 && !busy && !error;
  const custom = run?.cases[0]?.id === CUSTOM;

  return (
    <div className="res__body">
      {error && (
        <p className="res__err mono">
          <span className="acc">error</span> {error}
        </p>
      )}

      {idle && (
        <p className="mono dim res__idle">
          Nothing run yet. {language.label} · ⌘↵ runs the samples, ⇧⌘↵ submits.
        </p>
      )}

      {busy && <div className="res__bar" aria-hidden />}

      {run && (
        <section className="res__sec">
          <div className="res__head">
            <span className="mono dim">{custom ? "custom run" : "sample run"}</span>
            <VerdictMark code={run.verdict} full />
          </div>
          {run.message && <p className="mono res__msg">{run.message}</p>}
          {run.cases.map((c, i) => (
            // keyed by the run: a fresh run is a fresh row, so a case that
            // has just started failing opens itself rather than inheriting
            // the collapsed state of the passing one before it
            <CaseRow key={`${run.id}:${c.id}`} c={c} index={i + 1} />
          ))}
        </section>
      )}

      {submissions.length > 0 && (
        <section className="res__sec">
          <div className="res__head">
            <span className="mono dim">submissions</span>
            <span className="mono dim">{submissions.length}</span>
          </div>
          {submissions.map((s, n) => (
            <div key={s.id}>
              <div className="sub">
                <span className="mono dim">{s.id}</span>
                <VerdictMark code={s.verdict} full />
                <span className="mono dim sub__meta">
                  {s.cases.length === 0
                    ? ""
                    : s.failedOn !== null
                      ? `on test ${s.failedOn} of ${s.cases.length}`
                      : `${s.cases.length} test${s.cases.length === 1 ? "" : "s"}`}
                </span>
                <span className="mono dim sub__nums">
                  {ms(s.ms)} · {mb(s.memoryKb)}
                </span>
              </div>
              {/* the newest is told test by test; the ones before it, in a line */}
              {n === 0 && s.message && <p className="mono res__msg">{s.message}</p>}
              {n === 0 &&
                s.cases.map((c, i) => <CaseRow key={`${s.id}:${c.id}`} c={c} index={i + 1} />)}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
