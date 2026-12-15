"use client";

import { useState, type ReactNode } from "react";
import { CodePane, CollapseButton, Disclosure, VerdictMark } from "./ui";
import { ms, type Language } from "@/lib/content";
import { CUSTOM, type CaseResult, type RunResult, type Submission } from "@/lib/judge";

/** The judge reports memory in kB; a solution's footprint reads better in MB. */
const mb = (n: number) => `${(n / 1024).toFixed(1)} MB`;

const nums = (c: { ms: number; memoryKb: number }) => `${ms(c.ms)} · ${mb(c.memoryKb)}`;

const clock = (at: string) =>
  new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export type ResultsView = "run" | "submissions";

/**
 * A line that folds open. The chevron is the control, for the keyboard and a
 * screen reader; the rest of the line answers a click too, as a convenience,
 * without claiming to be a second button around the first.
 */
function Fold({
  line,
  tail,
  label,
  open,
  onToggle,
  children,
  className,
}: {
  line: ReactNode;
  /** the line's end, kept with the chevron when the line wraps */
  tail: ReactNode;
  /** what folds, for the chevron's name */
  label: string;
  open: boolean;
  onToggle: () => void;
  /** null when there is nothing more to see */
  children: ReactNode | null;
  className: string;
}) {
  // drawn the first time it opens, then kept, so a long list costs nothing folded
  const [seen, setSeen] = useState(open);
  if (open && !seen) setSeen(true);
  const live = children !== null;

  return (
    <div className="fold" data-open={(open && live) || undefined}>
      <div className={className} data-live={live || undefined} onClick={live ? onToggle : undefined}>
        {line}
        <span className="fold__tail">
          {tail}
          {live && <CollapseButton open={open} onToggle={onToggle} label={label} />}
        </span>
      </div>
      {live && <Disclosure open={open}>{seen && children}</Disclosure>}
    </div>
  );
}

/** One test: its verdict and cost, and what went in and came out on demand. */
function CaseRow({ c, name }: { c: CaseResult; name: string }) {
  const [open, setOpen] = useState(c.verdict !== "AC");
  const detail = c.input !== undefined || c.output !== undefined || Boolean(c.message);

  return (
    <Fold
      className="case__line"
      label={name}
      open={open}
      onToggle={() => setOpen((o) => !o)}
      line={
        <>
          <span className="mono dim case__name">{name}</span>
          <VerdictMark code={c.verdict} />
        </>
      }
      tail={<span className="mono dim">{nums(c)}</span>}
    >
      {detail ? (
        <div className="case__detail">
          {c.message && <p className="mono case__msg">{c.message}</p>}
          <div className="case__io">
            {c.input !== undefined && <CodePane label="input" text={c.input} />}
            {c.expected !== undefined && <CodePane label="expected" text={c.expected} />}
            {c.output !== undefined && <CodePane label="your output" text={c.output} />}
          </div>
        </div>
      ) : null}
    </Fold>
  );
}

function RunView({ run }: { run: RunResult }) {
  const custom = run.cases[0]?.id === CUSTOM;
  const passed = run.cases.filter((c) => c.verdict === "AC").length;
  const n = run.cases.length;

  return (
    <section className="res__sec">
      <div className="res__head">
        <VerdictMark code={run.verdict} full />
        <span className="mono dim">
          {custom ? "your input" : `${passed} of ${n} sample${n === 1 ? "" : "s"} passed`}
        </span>
      </div>
      {run.message && <p className="mono res__msg">{run.message}</p>}
      {run.cases.map((c, i) => (
        // keyed by the run: a fresh run is a fresh row, so a case that has just
        // started failing opens itself rather than keeping the passing one's fold
        <CaseRow key={`${run.id}:${c.id}`} c={c} name={custom ? "input" : `sample ${i + 1}`} />
      ))}
    </section>
  );
}

function SubmissionRow({ s, no, newest }: { s: Submission; no: number; newest: boolean }) {
  const [open, setOpen] = useState(newest);
  const n = s.cases.length;
  const how =
    n === 0 ? "" : s.failedOn !== null ? `on test ${s.failedOn} of ${n}` : `${n} test${n === 1 ? "" : "s"}`;

  return (
    <Fold
      className="sub"
      label={`submission ${no}`}
      open={open}
      onToggle={() => setOpen((o) => !o)}
      line={
        <>
          <span className="mono dim sub__no">#{no}</span>
          <VerdictMark code={s.verdict} full />
          <span className="mono dim sub__meta">{how}</span>
        </>
      }
      tail={
        <span className="mono dim">
          {n > 0 && `${nums(s)} · `}
          {clock(s.at)}
        </span>
      }
    >
      {s.message || n > 0 ? (
        <div className="sub__cases">
          {s.message && <p className="mono res__msg">{s.message}</p>}
          {s.cases.map((c, i) => (
            <CaseRow key={`${s.id}:${c.id}`} c={c} name={`test ${i + 1}`} />
          ))}
        </div>
      ) : null}
    </Fold>
  );
}

export function JudgeResults({
  view,
  run,
  submissions,
  busy,
  error,
  language,
}: {
  view: ResultsView;
  run: RunResult | null;
  submissions: Submission[];
  busy: "run" | "submit" | null;
  error: string | null;
  language: Language;
}) {
  const waiting = busy === (view === "run" ? "run" : "submit");

  return (
    <div className="res__body">
      {error && (
        <p className="res__err mono">
          <span className="acc">error</span> {error}
        </p>
      )}

      {busy && <div className="res__bar" aria-hidden />}

      {view === "run" &&
        (run ? (
          <RunView run={run} />
        ) : (
          !waiting && (
            <p className="mono dim res__idle">
              Nothing run yet. ⌘↵ runs the samples in {language.label}; pick custom to run your own
              input.
            </p>
          )
        ))}

      {view === "submissions" &&
        (submissions.length > 0 ? (
          <section className="res__sec">
            {submissions.map((s, i) => (
              <SubmissionRow key={s.id} s={s} no={submissions.length - i} newest={i === 0} />
            ))}
          </section>
        ) : (
          !waiting && (
            <p className="mono dim res__idle">
              No submissions yet. ⇧⌘↵ sends this solution to every test.
            </p>
          )
        ))}
    </div>
  );
}
