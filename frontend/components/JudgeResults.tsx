"use client";

import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import { BarButton, BarLink, CodePane, DataPane, Disclosure, Feed, FeedEmpty, FeedFailed, FeedMore, Glyph, Judging, Loading, Spot, TextButton, TextLink, ToggleChip, VerdictMark, When, spot } from "./ui";
import { languageById, ms, problemHref, verdictLabel, type VerdictCode } from "@/lib/content";
import { counted } from "@/lib/counted";
import { verdictHelp } from "@/lib/helplinks";
import type { CaseData, CaseResult, Progress, SubmissionReport, SubmissionSummary } from "@/lib/judge";
import type { Action, Practice, Runner } from "@/lib/runner";
import { isWaiting, useCase, useSubmission } from "@/lib/submissions";
import { useEver } from "@/lib/unfold";

const memory = (kb: number) => kb < 1024 ? `${kb} KB` : `${(kb / 1024).toFixed(1)} MB`;
const count = (cases: CaseResult[], verdict: VerdictCode) => cases.filter((c) => c.verdict === verdict).length;
const passed = (cases: CaseResult[]) => count(cases, "AC");

function Chevron() {
  return (
    <Glyph size={16} weight={1.5} className="result-chevron">
      <path d="m4 6 4 4 4-4" />
    </Glyph>
  );
}

/** The words here begin with a capital. */
const Failed = (props: Omit<ComponentProps<typeof FeedFailed>, "retry">) => <FeedFailed {...props} retry="Try again" />;

function Peaks({ result }: { result: Pick<SubmissionReport, "ms" | "memoryKb"> }) {
  return (
    <span className="res__peaks">
      <span><span className="mono dim">max time</span>{ms(result.ms)}</span>
      <span><span className="mono dim">peak memory</span>{memory(result.memoryKb)}</span>
    </span>
  );
}

function Columns({ practice = false }: { practice?: boolean }) {
  return (
    <div className="case__cols mono dim">
      <span>test</span><span>{practice ? "result" : "verdict"}</span><span>time</span><span>memory</span>
    </div>
  );
}

// Keep sample data mounted during the closing transition.
function Details({ open, children }: { open: boolean; children: ReactNode }) {
  const seen = useEver(open);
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

/** A test left out after one that failed: there is nothing to open. */
function SkippedRow({ name }: { name: string }) {
  return (
    <div className="case__line">
      <span className="case__name mono">{name}</span>
      <VerdictMark code="SK" full />
    </div>
  );
}

/** What a case was given, what it should print, what it printed, and what went wrong. Of a
 * submission's case the server says how long each file is and where the whole of it is. */
function CaseDetail({ c, compared = true }: {
  c: CaseResult & Partial<Pick<CaseData, "inputBytes" | "expectedBytes" | "downloads">>;
  compared?: boolean;
}) {
  // a submission's files come already cut
  const limit = c.downloads ? Infinity : undefined;
  return (
    <>
      {c.message && c.verdict !== "EX" && <pre className="res__msg">{c.message}</pre>}
      <div className="case__io">
        {c.input != null && <DataPane label="input" text={c.input} limit={limit} bytes={c.inputBytes ?? 0}
          href={c.downloads?.input ?? undefined} empty="Empty input" />}
        {compared && c.expected != null && <DataPane label="expected" text={c.expected} limit={limit} bytes={c.expectedBytes ?? 0}
          href={c.downloads?.answer ?? undefined} empty="Empty output" />}
        {c.output != null && <DataPane label="your output" text={c.output} limit={limit} bytes={c.outputBytes ?? 0}
          href={c.downloads?.output ?? undefined} empty="No output" />}
      </div>
    </>
  );
}

function runSummary(run: Practice) {
  if (run.stdin !== undefined) return run.verdict === "EX" ? "Output ready" : verdictLabel(run.verdict);
  if (run.verdict !== "AC" && run.verdict !== "WA") return verdictLabel(run.verdict);
  return `${passed(run.cases)} of ${counted(run.cases.length, "sample")} passed`;
}

/** Where the member's submissions stand: the one going in, or else the latest. */
export function submitStatus({ busy, uncertain, error, history }: Runner) {
  if (busy === "submit") return uncertain ? "Checking whether your submission was saved…" : "Sending your solution…";
  if (error?.action === "submit") return "Submission failed";
  const latest = history.items[0];
  return latest ? verdictLabel(latest.verdict) : "";
}

/** The same with how far the judge is, for the eye: read aloud, each step would talk over the last. */
export function submitProgress(judge: Runner) {
  const far = !judge.busy && !judge.error && judge.history.items[0]?.progress;
  return submitStatus(judge) + (far ? ` · ${far.verdicts.length} of ${far.tests}` : "");
}

/** What just happened, as a screen reader is told it; an error speaks for itself. */
export function judgeStatus(judge: Runner) {
  const { busy, ahead, completed, error, runs } = judge;
  if (error) return "";
  if (ahead) return `Waiting for ${counted(ahead, "run")} before yours…`;
  if (busy && busy !== "submit") return busy === "custom" ? "Running your input…" : "Running samples…";
  if (busy || completed === "submit") return submitStatus(judge);
  const run = completed && runs[completed];
  return run ? runSummary(run) : "";
}

/** A run or a submission on its way, or why it did not go through. */
export function JudgeNotice({ judge, action, tests }: {
  judge: Runner;
  action: Action;
  /** how many tests it is run on, where that is known before the judge says */
  tests?: number;
}) {
  const { busy, ahead, progress, error, uncertain } = judge;
  // nothing is compared with input of the reader's own, so no cell is right or wrong
  const verdicts = action === "custom" ? progress?.verdicts.map(() => "EX" as const) : progress?.verdicts;
  return (
    <>
      {busy === action && <Judging label={judgeStatus(judge)} tests={progress?.tests ?? tests} verdicts={verdicts} waiting={ahead > 0} />}
      {error?.action === action && (
        <p role="alert" className="res__err">
          {error.message}
          {uncertain && action === "submit" ? <button onClick={judge.check}>Check history</button> :
            error.message.startsWith("Reload") ? <button onClick={() => location.reload()}>Reload</button> :
              <button onClick={judge.clearError}>Dismiss</button>}
        </p>
      )}
    </>
  );
}

export function RunView({ run, stdin }: {
  run: Practice;
  /** what the input field holds now; what a run was given is shown once they differ */
  stdin?: string;
}) {
  const { cases } = run;
  const custom = run.stdin !== undefined;
  const peak = cases.reduce((p, c) => ({
    ms: Math.max(p.ms, c.ms), memoryKb: Math.max(p.memoryKb, c.memoryKb),
  }), { ms: 0, memoryKb: 0 });
  return (
    <section className="res__sec">
      <div className="res__head">
        <span className="res__summary">
          <strong className="practice-result" data-pass={custom && run.verdict === "EX" ? undefined : run.verdict === "AC"}>{runSummary(run)}</strong>
          <span className="res__meta">
            {languageById(run.language).label} · <When iso={run.at} precise />
          </span>
        </span>
        {cases.length > 0 && <Peaks result={peak} />}
      </div>
      {run.message && <pre className="res__msg">{run.message}</pre>}
      {cases.length > 0 && !custom && <Columns practice />}
      {cases.map((c, i) => custom ? (
        <div className="case__detail" key={c.id}>
          <CaseDetail c={stdin === run.stdin ? { ...c, input: null } : c} compared={false} />
        </div>
      ) : (
        <CaseRow key={c.id} c={c} name={`Sample ${i + 1}`} practice><CaseDetail c={c} /></CaseRow>
      ))}
    </section>
  );
}

function Source({ of: row }: { of: SubmissionSummary }) {
  const source = useSubmission(row.id, "source");
  if (source.isPending) return <Loading label="Loading code…" />;
  if (source.isError) return <Failed onRetry={source.refetch}>Couldn’t load submitted code.</Failed>;
  return <CodePane label="Submitted code" text={source.data} lang={row.language} numbered />;
}

/** "Sample 1", "Sample 2", "Test 1", …: samples and tests are each counted from 1. */
function caseNames(cases: CaseResult[]) {
  const seen = { sample: 0, test: 0 };
  return cases.map((c) => {
    const kind = c.sample ? "sample" : "test";
    seen[kind] += 1;
    return `${c.sample ? "Sample" : "Test"} ${seen[kind]}`;
  });
}

/** A submission's case, refreshed when reopened after a possible rejudge. */
function SavedCase({ id, n, c, name, open, onToggle }: {
  id: string;
  /** its place in the report, from 1 */
  n: number;
  c: CaseResult;
  name: string;
  open: boolean;
  onToggle: () => void;
}) {
  const data = useCase(id, n, open);
  return (
    <CaseRow c={c} name={name} open={open} onToggle={onToggle}>
      {data.data ? (
        <>
          <CaseDetail c={{ ...c, ...data.data }} />
          {data.data.changed ? (
            <p className="mono dim">This test has changed since the submission was judged: only what the code printed is kept.</p>
          ) : data.data.input == null && (
            <p className="mono dim">Judged before tests were kept with submissions: only its verdict is known.</p>
          )}
        </>
      ) : data.isError ? (
        <Failed onRetry={data.refetch}>Couldn’t load {name.toLowerCase()}.</Failed>
      ) : <Loading label={`Loading ${name.toLowerCase()}…`} />}
    </CaseRow>
  );
}

/** What a report opens with: `children` on one side, and the way to the problem and the code. */
function ReportTools({ row, profile, children }: { row: SubmissionSummary; profile: boolean; children: ReactNode }) {
  const [code, setCode] = useState(false);
  // for whoever wrote it, beside the problem it is for
  const help = !profile && verdictHelp(row.verdict);
  return (
    <>
      <div className="report-tools">
        {children}
        {help && <Spot name="verdict-help"><TextLink href={help}>What to check</TextLink></Spot>}
        <div className="report-actions">
          {profile && <BarLink href={problemHref(row.problem)}>View problem</BarLink>}
          <BarButton expanded={code} onClick={() => setCode(!code)}>
            <Glyph size={14} weight={1.4}>
              <path d="m5 4-4 4 4 4m6-8 4 4-4 4M10 2 6 14" />
            </Glyph>
            {code ? "Hide code" : "View code"}
          </BarButton>
        </div>
      </div>
      {code && <div className="report-code"><Source of={row} /></div>}
    </>
  );
}

function SubmissionCases({ row, s, profile }: {
  row: SubmissionSummary;
  s: SubmissionReport;
  profile: boolean;
}) {
  const [failedOnly, setFailedOnly] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const n = s.cases.length;
  const ok = passed(s.cases);
  const skipped = count(s.cases, "SK");
  const names = caseNames(s.cases);
  const shown = s.cases.flatMap((c, i) => failedOnly && (c.verdict === "AC" || c.verdict === "SK") ? [] : [i]);
  const toggle = (i: number) => setOpen((was) => {
    const next = new Set(was);
    if (!next.delete(i)) next.add(i);
    return next;
  });
  return (
    <>
      <ReportTools row={row} profile={profile}>
        {n > 0 && (
          <>
            <div className="sub__counts">
              <strong>{ok} of {n} passed</strong>
              {s.failedOn && <span>First failure · {names[s.failedOn - 1]}</span>}
              {skipped > 0 && <Spot name="skipped"><span>{skipped} skipped</span></Spot>}
              {(ok > 0 || skipped > 0) && ok < n && (
                <Spot name={!failedOnly && "failed-only"}>
                  <ToggleChip on={failedOnly} onChange={setFailedOnly}>
                    {failedOnly ? "Show all tests" : `Show failed (${n - ok - skipped})`}
                  </ToggleChip>
                </Spot>
              )}
            </div>
            <Peaks result={s} />
          </>
        )}
      </ReportTools>
      {s.message && <pre className="res__msg">{s.message}</pre>}
      {n > 0 && (
        <>
          <Columns />
          {shown.map((i) => s.cases[i].verdict === "SK" ? <SkippedRow key={s.cases[i].id} name={names[i]} /> : (
            <SavedCase key={s.cases[i].id} id={row.id} n={i + 1} c={s.cases[i]} name={names[i]}
              open={open.has(i)} onToggle={() => toggle(i)} />
          ))}
        </>
      )}
    </>
  );
}

/** What the judge is doing with a submission, or that it has not come to it. */
const workOn = (p: Progress | null | undefined) =>
  !p ? "Waiting for the judge…" : p.verdicts.length ? "Judging…" : "Compiling, then the first test…";

function SavedDetail({ row, profile }: { row: SubmissionSummary; profile: boolean }) {
  return isWaiting(row) ? (
    <>
      <Judging label={workOn(row.progress)} tests={row.progress?.tests} verdicts={row.progress?.verdicts} waiting={!row.progress} />
      <ReportTools row={row} profile={profile}>
        <span className="sub__counts">Saved. The verdict shows here once it has been judged.</span>
      </ReportTools>
    </>
  ) : <Judged row={row} profile={profile} />;
}

function Judged({ row, profile }: { row: SubmissionSummary; profile: boolean }) {
  const detail = useSubmission(row.id, "report");
  if (detail.data) return <SubmissionCases row={row} s={detail.data} profile={profile} />;
  if (detail.isPending) return <Loading label="Loading submission…" />;
  return <Failed onRetry={detail.refetch}>Couldn’t load this submission.</Failed>;
}

/** A list of submissions as far as it has been read, and how to read it again. */
type HistoryList = {
  items: SubmissionSummary[];
  pending: boolean;
  /** the list itself couldn't be read */
  failed: boolean;
  retry: () => unknown;
};

/**
 * The current member's submissions to a problem. The one just made, or the latest,
 * has the whole sheet to itself; the ones before it are a scroll below.
 */
export function ProblemSubmissions({ judge, visible }: { judge: Runner; visible: boolean }) {
  const { query } = judge.history;
  // the one being sent is saved already, and has the notice in its place
  const items = judge.history.items.slice(judge.busy === "submit" && judge.history.items[0]?.verdict === "RUN" ? 1 : 0);
  const past = useRef<HTMLElement>(null);
  // its report is asked for once the sheet is first opened
  const seen = useEver(visible);

  const sending = judge.busy === "submit" || judge.error?.action === "submit";
  const current = sending ? undefined : items[0];
  const before = current ? items.slice(1) : items;
  const failed = query.isError && !query.isFetchNextPageError;
  return (
    <>
      <section className="subs__now" aria-label="Current submission">
        <JudgeNotice judge={judge} action="submit" />
        {judge.uncertain && !sending &&
          <div className="run-options"><BarButton onClick={judge.check}>Check history</BarButton></div>}
        {current && seen && (
          <div key={current.id} className="sub">
            <div className="row--submission">
              {/* another verdict is another mark, so it lands as one */}
              <VerdictMark key={current.verdict} code={current.verdict} full />
              <span className="attempt-lang">{languageById(current.language).label}</span>
              <When iso={current.at} precise />
            </div>
            <SavedDetail row={current} profile={false} />
          </div>
        )}
        {!sending && (query.isPending ? <Loading label="Loading submissions…" /> : failed ? (
          <Failed onRetry={query.refetch}>Couldn’t load submissions.</Failed>
        ) : !current && <FeedEmpty>You haven’t submitted a solution yet.</FeedEmpty>)}
        {before.length > 0 && (
          <div className="subs__more">
            <TextButton onClick={() => {
              const box = past.current?.parentElement;
              if (box) box.scrollTop = past.current!.offsetTop;
            }}>past submissions ↓</TextButton>
          </div>
        )}
      </section>
      {before.length > 0 && (
        <section className="subs__past" aria-label="Past submissions" ref={past}>
          <History list={{ items: before, pending: false, failed: false, retry: () => {} }}
            footer={
              <FeedMore more={query.hasNextPage} busy={query.isFetchingNextPage}
                error={query.isFetchNextPageError ? "Couldn’t load older submissions." : null}
                onMore={() => query.fetchNextPage()}>
                {query.isFetchNextPageError ? "Try again" : "Older submissions"}
              </FeedMore>
            } />
        </section>
      )}
    </>
  );
}

/** Submissions, each opening onto its report: the report is asked for when it is first opened. */
export function History({ list, footer, profile }: {
  list: HistoryList;
  /** the way to more of them */
  footer?: ReactNode;
  profile?: "own" | "other";
}) {
  const { items, failed } = list;
  const [expanded, expand] = useState<string | null>(null);
  if (list.pending) return <Loading label="Loading submissions…" />;
  if (!items.length && !failed) return (
    <FeedEmpty action={profile && <BarLink href="/problemset">View problemset</BarLink>}>
      {profile === "other" ? "No submissions yet." : "You haven’t submitted a solution yet."}
    </FeedEmpty>
  );
  return (
    <div className={profile && "res__body profile-history"}>
      {failed && <Failed onRetry={list.retry}>Couldn’t load submissions.</Failed>}
      <Feed>
        {items.map(s => {
          const open = expanded === s.id;
          return (
            <section key={s.id} className="attempt">
              <button type="button" className="row--submission" aria-expanded={open}
                aria-label={`${s.title}, ${verdictLabel(s.verdict)}, ${languageById(s.language).label}, ${new Date(s.at).toLocaleString()}`}
                onClick={() => expand(open ? null : s.id)}>
                <VerdictMark code={s.verdict} full />
                {profile && <strong className="attempt-title" {...spot(!open && "submission")}>{s.title}</strong>}
                <span className="attempt-lang">{languageById(s.language).label}</span>
                <When iso={s.at} precise />
                <Chevron />
              </button>
              <Details open={open}><SavedDetail row={s} profile={!!profile} /></Details>
            </section>
          );
        })}
      </Feed>
      {footer}
    </div>
  );
}
