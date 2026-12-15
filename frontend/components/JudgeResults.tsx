"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CodePane, Disclosure, VerdictMark } from "./ui";
import { languageById, ms, type Language, type Sample } from "@/lib/content";
import { CUSTOM, type CaseResult, type RunResult, type Submission } from "@/lib/judge";

export type ResultsView = "run" | "submissions";

const memory = (kb: number) => kb < 1024 ? `${kb} KB` : `${(kb / 1024).toFixed(1)} MB`;
const passed = (cases: CaseResult[]) => cases.filter((c) => c.verdict === "AC").length;

function Peaks({ result }: { result: Pick<Submission, "ms" | "memoryKb"> }) {
  return (
    <span className="res__peaks">
      <span><span className="mono dim">max time</span>{ms(result.ms)}</span>
      <span><span className="mono dim">peak memory</span>{memory(result.memoryKb)}</span>
    </span>
  );
}

function Columns() {
  return (
    <div className="case__cols mono dim">
      <span>test</span><span>verdict</span><span>time</span><span>memory</span>
    </div>
  );
}

// Large submissions stay cheap until opened. Keep the contents during the
// closing transition so the shared disclosure can animate in both directions.
function Details({ open, children }: { open: boolean; children: ReactNode }) {
  const [seen, setSeen] = useState(open);
  if (open && !seen) setSeen(true);
  return <Disclosure open={open}>{seen && children}</Disclosure>;
}

function CaseRow({ c, name, children }: {
  c: CaseResult;
  name: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const row = (
    <>
      <span className="case__name mono">{name}</span>
      <VerdictMark code={c.verdict} full />
      <span>{ms(c.ms)}</span>
      <span>{memory(c.memoryKb)}</span>
      <svg className="case__icon" width="16" height="16" viewBox="0 0 16 16"
        fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
        {children ? (
          <path d="M2 1.5h12v13H2zM5 5.5h6M8 2.5v6M5 11.5h6" />
        ) : (
          <path d="M3 7h10v7H3zM5 7V5a3 3 0 016 0v2M8 9.5v2" />
        )}
      </svg>
    </>
  );
  if (!children) return <div className="case__line">{row}</div>;

  return (
    <>
      <button className="case__line" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {row}
      </button>
      <Details open={open}><div className="case__detail">{children}</div></Details>
    </>
  );
}

function RunView({ run }: { run: RunResult }) {
  const { cases } = run;
  const custom = run.custom ?? (cases[0]?.id === CUSTOM);
  const count = cases.length;
  const peak = cases.reduce((p, c) => ({
    ms: Math.max(p.ms, c.ms), memoryKb: Math.max(p.memoryKb, c.memoryKb),
  }), { ms: 0, memoryKb: 0 });

  return (
    <section className="res__sec">
      <div className="res__head">
        <span className="res__summary">
          <VerdictMark code={run.verdict} full />
          {!custom && (
            <span className="res__meta">
              {run.language && `${languageById(run.language).label} · `}
              {count ? `${passed(cases)} of ${count} sample${count === 1 ? "" : "s"} passed` : "Samples"}
            </span>
          )}
        </span>
        {count > 0 && <Peaks result={peak} />}
      </div>
      {run.message && <pre className="res__msg">{run.message}</pre>}
      {count > 0 && !custom && <Columns />}
      {cases.map((c, i) => {
        const detail = (
          <>
            {c.message && c.verdict !== "EX" && <pre className="res__msg">{c.message}</pre>}
            <div className="case__io">
              {c.input != null && <CodePane label="input" text={c.input} empty="Empty input" numbered />}
              {!custom && c.expected != null && <CodePane label="expected" text={c.expected} empty="Empty output" numbered />}
              {c.output != null && (
                <CodePane label="your output" text={c.output} empty="No output" numbered />
              )}
            </div>
          </>
        );
        return custom ? (
          <div className="case__detail" key={c.id}>{detail}</div>
        ) : (
          <CaseRow key={c.id} c={c} name={`sample ${i + 1}`}>
            {detail}
          </CaseRow>
        );
      })}
    </section>
  );
}

function SubmissionCases({ s, samples }: { s: Submission; samples: Sample[] }) {
  const [failedOnly, setFailedOnly] = useState(false);
  const n = s.cases.length;
  const ok = passed(s.cases);
  return (
    <>
      {s.message && <pre className="res__msg">{s.message}</pre>}
      {n > 0 && (
        <>
          <div className="sub__counts">
            <span>{ok} of {n} passed</span>
            {ok > 0 && ok < n && (
              <button type="button" aria-pressed={failedOnly} onClick={() => setFailedOnly(!failedOnly)}>
                {failedOnly ? "Show all tests" : `Show failed (${n - ok})`}
              </button>
            )}
          </div>
          <Columns />
          {s.cases.map((c, i) => {
            if (failedOnly && c.verdict === "AC") return null;
            // Only the public statement supplies submission details. Even a
            // legacy API response containing stderr must never open a hidden row.
            const sample = samples[Number(c.id) - 1];
            return (
              <CaseRow
                key={c.id}
                c={c}
                name={`${sample ? "sample" : "hidden"} ${i + 1}`}
              >
                {sample && (
                  <div className="case__io">
                    <CodePane label="input" text={sample.input} numbered />
                    <CodePane label="expected" text={sample.output} numbered />
                  </div>
                )}
              </CaseRow>
            );
          })}
        </>
      )}
    </>
  );
}

function History({ submissions, samples }: { submissions: Submission[]; samples: Sample[] }) {
  const [expanded, setExpanded] = useState<string | null>(submissions[0].id);
  return (
    <section className="res__sec">
      {submissions.map((s) => {
        const n = s.cases.length;
        const open = expanded === s.id;
        return (
          <div key={s.id} className="sub">
            <button className="res__head" type="button" aria-expanded={open}
              onClick={() => setExpanded(open ? null : s.id)}>
              <span className="res__summary">
                <span className="sub__meta mono">
                  {languageById(s.language).label} · <time dateTime={s.at}>
                    {new Date(s.at).toLocaleTimeString("en-GB", { hour12: false })}
                  </time>
                </span>
                <VerdictMark code={s.verdict} full />
              </span>
              {n > 0 && <Peaks result={s} />}
            </button>
            <Details open={open}><SubmissionCases s={s} samples={samples} /></Details>
          </div>
        );
      })}
    </section>
  );
}

export function JudgeResults({
  view, run, submissions, busy, error, language, samples = [], clearError,
}: {
  view: ResultsView;
  run: RunResult | null;
  submissions: Submission[];
  busy: "run" | "submit" | null;
  error: string | null;
  language: Language;
  samples?: Sample[];
  clearError?: () => void;
}) {
  const waiting = busy === (view === "run" ? "run" : "submit");
  return (
    <div className="res__body">
      {waiting ? (
        <>
          <div className="res__bar" aria-hidden />
          <p className="res__idle" role="status">{busy === "run" ? "Running code…" : "Judging all tests…"}</p>
        </>
      ) : error ? (
        <p className="res__err" role="alert">
          {error}
          {clearError && <button type="button" onClick={clearError}>Dismiss</button>}
          {error === "sign in first" && <> · <Link href="/signin">Sign in</Link></>}
        </p>
      ) : view === "run" ? (
        run ? <RunView key={run.id} run={run} /> :
          <p className="res__idle">Choose samples or custom input, then run your {language.label} solution.</p>
      ) : submissions.length ? (
        <History key={submissions[0].id} submissions={submissions} samples={samples} />
      ) : (
        <p className="res__idle">Submit your solution to check every sample and hidden test.</p>
      )}
    </div>
  );
}
