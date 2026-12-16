"use client";

import { caseFileHref, useCase, useSubmission, type HistoryState } from "@/lib/submissions";
import { useState, type ReactNode } from "react";
import { BarButton, BarLink, CodePane, Disclosure, Feed, FeedEmpty, FeedMore, Loading, VerdictMark, When } from "./ui";
import { languageById, ms, problemHref, verdictLabel } from "@/lib/content";
import type { Practice } from "@/lib/runner";
import { type CaseResult, type SubmissionReport, type SubmissionSummary } from "@/lib/judge";


const memory = (kb: number) => kb < 1024 ? `${kb} KB` : `${(kb / 1024).toFixed(1)} MB`;
const passed = (cases: CaseResult[]) => cases.filter((c) => c.verdict === "AC").length;

function Chevron() {
  return (
    <svg className="result-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" fill="none" />
    </svg>
  );
}

function Peaks({ result }: { result: Pick<SubmissionReport, "ms" | "memoryKb"> }) {
  return (
    <span className="res__peaks">
      <span><span className="mono dim">max time</span>{ms(result.ms)}</span>
      <span><span className="mono dim">peak memory</span>{memory(result.memoryKb)}</span>
    </span>
  );
}

function Columns({ practice = false }: { practice?: boolean } = {}) {
  return (
    <div className="case__cols mono dim">
      <span>test</span><span>{practice ? "result" : "verdict"}</span><span>time</span><span>memory</span>
    </div>
  );
}

// Keep sample data mounted during the closing transition.
function Details({ open, children }: { open: boolean; children: ReactNode }) {
  const [seen, setSeen] = useState(open);
  if (open && !seen) setSeen(true);
  return <Disclosure open={open}>{seen && children}</Disclosure>;
}

/** A case's row, opening onto what it was given and printed. Open by itself, unless `open` and `onToggle` say. */
function CaseRow({ c, name, practice = false, open: shown, onToggle, children }: {
  c: CaseResult;
  name: string;
  /** a run on the samples, told as passed or not rather than by verdict */
  practice?: boolean;
  open?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}) {
  const [own, setOwn] = useState(false);
  const open = shown ?? own;
  const result = practice && c.verdict === "AC" ? "Passed" :
    practice && c.verdict === "WA" ? "Output differs" : verdictLabel(c.verdict);
  return (
    <>
      <button className="case__line" type="button" aria-expanded={open} onClick={onToggle ?? (() => setOwn(!own))}
        aria-label={`${name}, ${result}, ${ms(c.ms)}, ${memory(c.memoryKb)}`}>
        <span className="case__name mono">{name}</span>
        {practice ? <span className="practice-result" data-pass={c.verdict === "AC"}>{result}</span>
          : <VerdictMark code={c.verdict} full />}
        <span>{ms(c.ms)}</span>
        <span>{memory(c.memoryKb)}</span>
        <Chevron />
      </button>
      <Details open={open}><div className="case__detail">{children}</div></Details>
    </>
  );
}

/** What a case was given, what it should print, what it printed, and what went wrong. */
function CaseDetail({ c, compared = true }: { c: CaseResult; compared?: boolean }) {
  return (
    <>
      {c.message && c.verdict !== "EX" && <pre className="res__msg">{c.message}</pre>}
      <div className="case__io">
        {c.input != null && <CodePane label="input" text={c.input} empty="Empty input" numbered />}
        {compared && c.expected != null && <CodePane label="expected" text={c.expected} empty="Empty output" numbered />}
        {c.output != null && <CodePane label="your output" text={c.output} empty="No output" numbered />}
      </div>
    </>
  );
}

export function runSummary(run: Practice) {
  if (run.custom) return "Custom input · " + (run.verdict === "EX" ? "Output ready" : verdictLabel(run.verdict));
  if (run.verdict !== "AC" && run.verdict !== "WA") return "Samples · " + verdictLabel(run.verdict);
  const count = run.cases.length;
  return `${passed(run.cases)} of ${count} sample${count === 1 ? "" : "s"} passed`;
}

function RunView({ run, open, toggle }: { run: Practice; open: boolean; toggle: () => void }) {
  const { cases, custom } = run;
  const peak = cases.reduce((p, c) => ({
    ms: Math.max(p.ms, c.ms), memoryKb: Math.max(p.memoryKb, c.memoryKb),
  }), { ms: 0, memoryKb: 0 });
  return (
    <section className="res__sec">
      <button className="res__head" type="button" aria-expanded={open} onClick={toggle}>
        <span className="res__summary">
          <strong className="practice-result" data-pass={custom && run.verdict === "EX" ? undefined : run.verdict === "AC"}>{runSummary(run)}</strong>
          <span className="res__meta">
            {languageById(run.language).label} · <When iso={run.at} precise />
          </span>
        </span>
        {cases.length > 0 && <Peaks result={peak} />}
        <Chevron />
      </button>
      <Details open={open}>
        {run.message && <pre className="res__msg">{run.message}</pre>}
        {cases.length > 0 && !custom && <Columns practice />}
        {cases.map((c, i) => custom ? (
          <div className="case__detail case__custom" key={c.id}><CaseDetail c={c} compared={false} /></div>
        ) : (
          <CaseRow key={c.id} c={c} name={`Sample ${i + 1}`} practice><CaseDetail c={c} /></CaseRow>
        ))}
      </Details>
    </section>
  );
}

export function JudgeResults({ runs }: { runs: Practice[] }) {
  const [selected, select] = useState<{ latest: Practice; run: Practice | null }>();
  if (!runs.length) return null;
  const active = selected?.latest === runs[0] ? selected.run : runs[0];
  return runs.map((run, i) => (
    <RunView key={runs.length - i} run={run} open={active === run}
      toggle={() => select({ latest: runs[0], run: active === run ? null : run })} />
  ));
}

function Source({ id }: { id: string }) {
  const source = useSubmission(id, "source");
  if (source.isPending) return <Loading label="Loading code…" />;
  if (source.isError) return (
    <FeedEmpty action={<BarButton onClick={() => void source.refetch()}>Try again</BarButton>}>
      Couldn’t load submitted code.
    </FeedEmpty>
  );
  return <CodePane label="Submitted code" text={source.data} numbered />;
}

/** "Sample 1", "Sample 2", "Test 1", …: samples and tests are each counted from 1. */
export function caseNames(cases: CaseResult[]) {
  const seen = { sample: 0, test: 0 };
  return cases.map((c) => {
    const kind = c.sample ? "sample" : "test";
    seen[kind] += 1;
    return `${c.sample ? "Sample" : "Test"} ${seen[kind]}`;
  });
}

/** A submission's case, read from the API the first time it is opened. */
function SavedCase({ id, n, c, name, open, onToggle }: {
  id: string;
  /** its place in the report, from 1 */
  n: number;
  c: CaseResult;
  name: string;
  open: boolean;
  onToggle: () => void;
}) {
  const [asked, setAsked] = useState(open);
  if (open && !asked) setAsked(true);
  const data = useCase(id, n, asked);
  return (
    <CaseRow c={c} name={name} open={open} onToggle={onToggle}>
      {data.data ? (
        <>
          <CaseDetail c={{ ...c, ...data.data }} />
          {data.data.downloadable && (
            <div className="case__files">
              <BarLink href={caseFileHref(id, n, "input")} download>download input</BarLink>
              <BarLink href={caseFileHref(id, n, "answer")} download>download answer</BarLink>
            </div>
          )}
          {data.data.changed ? (
            <p className="mono dim">This test has changed since the submission was judged: only what the code printed is kept.</p>
          ) : data.data.input === undefined && (
            <p className="mono dim">Judged before tests were kept with submissions: only its verdict is known.</p>
          )}
        </>
      ) : data.isError ? (
        <FeedEmpty action={<BarButton onClick={() => void data.refetch()}>Try again</BarButton>}>
          Couldn’t load {name.toLowerCase()}.
        </FeedEmpty>
      ) : <Loading label={`Loading ${name.toLowerCase()}…`} />}
    </CaseRow>
  );
}

function SubmissionCases({ row, s, profile }: {
  row: SubmissionSummary;
  s: SubmissionReport;
  profile: boolean;
}) {
  const [failedOnly, setFailedOnly] = useState(false);
  const [code, setCode] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const n = s.cases.length;
  const ok = passed(s.cases);
  const names = caseNames(s.cases);
  const shown = s.cases.flatMap((c, i) => failedOnly && c.verdict === "AC" ? [] : [i]);
  const toggle = (i: number) => setOpen((was) => {
    const next = new Set(was);
    if (!next.delete(i)) next.add(i);
    return next;
  });
  return (
    <>
      <div className="report-tools">
        {n > 0 && (
          <>
            <div className="sub__counts">
              <strong>{ok} of {n} passed</strong>
              {s.failedOn && <span>First failure · {names[s.failedOn - 1]}</span>}
              {ok > 0 && ok < n && (
                <button type="button" aria-pressed={failedOnly} onClick={() => setFailedOnly(!failedOnly)}>
                  {failedOnly ? "Show all tests" : `Show failed (${n - ok})`}
                </button>
              )}
            </div>
            <Peaks result={s} />
          </>
        )}
        <div className="report-actions">
          {profile && <BarLink href={problemHref(row.problem)}>View problem</BarLink>}
          <BarButton expanded={code} onClick={() => setCode(!code)}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
              <path d="m5 4-4 4 4 4m6-8 4 4-4 4M10 2 6 14" />
            </svg>
            {code ? "Hide code" : "View code"}
          </BarButton>
        </div>
      </div>
      {code && <div className="report-code"><Source id={row.id} /></div>}
      {s.message && <pre className="res__msg">{s.message}</pre>}
      {n > 0 && (
        <>
          <Columns />
          {shown.map((i) => (
            <SavedCase key={s.cases[i].id} id={row.id} n={i + 1} c={s.cases[i]} name={names[i]}
              open={open.has(i)} onToggle={() => toggle(i)} />
          ))}
        </>
      )}
    </>
  );
}

function SavedDetail({ row, profile }: { row: SubmissionSummary; profile: boolean }) {
  const detail = useSubmission(row.id, "report");
  if (detail.data) return <SubmissionCases row={row} s={detail.data} profile={profile} />;
  if (detail.isPending) return <Loading label="Loading submission…" />;
  return <FeedEmpty action={<BarButton onClick={() => void detail.refetch()}>Try again</BarButton>}>
    Couldn’t load this submission.
  </FeedEmpty>;
}

/** A list of submissions as far as it has been read, and how to read it again. */
export type HistoryList = {
  items: SubmissionSummary[];
  pending: boolean;
  /** the list itself couldn't be read */
  failed: boolean;
  retry: () => void;
};

/** The current member's submissions to a problem, each opening onto its report, older ones below. */
export function ProblemHistory({ history, reveal, visible }: {
  history: HistoryState;
  reveal: number;
  visible: boolean;
}) {
  const { query, items } = history;
  return (
    <History reveal={reveal} visible={visible}
      list={{ items, pending: query.isPending, failed: query.isError && !query.isFetchNextPageError,
        retry: () => void query.refetch() }}
      footer={
        <FeedMore more={query.hasNextPage} busy={query.isFetchingNextPage}
          error={query.isFetchNextPageError ? "Couldn’t load older submissions." : null}
          onMore={() => void query.fetchNextPage()}>
          {query.isFetchNextPageError ? "Try again" : "Older submissions"}
        </FeedMore>
      } />
  );
}

/** Submissions, each opening onto its report: the report is asked for when it is first opened. */
export function History({ list, footer, profile, reveal = 0, visible = true }: {
  list: HistoryList;
  /** the way to more of them */
  footer?: ReactNode;
  profile?: "own" | "other";
  reveal?: number;
  visible?: boolean;
}) {
  const { items, failed } = list;
  const latest = items[0]?.id;
  const [selection, select] = useState<{ reveal: number; id: string | null }>();
  const expanded = selection?.reveal === reveal ? selection.id : profile ? null : latest;
  if (list.pending) return <Loading label="Loading submissions…" />;
  if (!items.length && !failed) return (
    <FeedEmpty action={profile && <BarLink href="/problemset">View problemset</BarLink>}>
      {profile === "other" ? "No submissions yet." : "You haven’t submitted a solution yet."}
    </FeedEmpty>
  );
  return (
    <div className={profile ? "res__body profile-history" : "submission-history"}>
      {failed && <FeedEmpty action={<BarButton onClick={list.retry}>Try again</BarButton>}>
        Couldn’t load submissions.
      </FeedEmpty>}
      <Feed>
        {items.map(s => {
          const open = expanded === s.id;
          return (
            <section key={s.id} className="attempt">
              <button type="button" className="row--submission" aria-expanded={open}
                aria-label={`${s.title}, ${verdictLabel(s.verdict)}, ${languageById(s.language).label}, ${new Date(s.at).toLocaleString()}`}
                onClick={() => select({ reveal, id: open ? null : s.id })}>
                <VerdictMark code={s.verdict} full />
                {profile && <strong className="attempt-title">{s.title}</strong>}
                <span className="attempt-lang">{languageById(s.language).label}</span>
                <When iso={s.at} precise />
                <Chevron />
              </button>
              <Details open={open && visible}><SavedDetail row={s} profile={!!profile} /></Details>
            </section>
          );
        })}
      </Feed>
      {footer}
    </div>
  );
}
