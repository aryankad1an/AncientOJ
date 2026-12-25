"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { firstLine } from "@/lib/firstline";
import {
  BarButton,
  Busy,
  ConfirmButton,
  DataPane,
  Disclosure,
  IconButton,
  Segmented,
  TextArea,
  TextButton,
  TextField,
  ToggleChip,
  VerdictMark,
  useModKey,
} from "../ui";
import { CodeField } from "./CodeField";
import { isStarter, originLabel, randomSeed, seedOf, starterOf, testLine, type Origin, type Test } from "@/lib/labs";
import { size } from "@/lib/bytes";
import { JUDGE, languageById, verdictLabel, type VerdictCode } from "@/lib/content";
import { testState, tooLongForSample, type TestBuild } from "@/lib/projects";

const ORIGINS = ["manual", "script"] as const;
const ANSWERS = ["solution", "custom"] as const;
const TOO_LONG = `too long to be a sample: its files may be ${size(JUDGE.sampleBytes)} at most`;

/**
 * One test: a line that says what goes in, what should come out and how it
 * went, with what is done to a whole test at its end, and under it, on demand,
 * the same three things in full.
 */
export function TestRow({
  n,
  test,
  slot,
  files,
  build,
  building,
  locked,
  failed,
  hasSolution,
  open,
  onToggle,
  onChange,
  onRun,
  onCopy,
  onRemove,
  onSolution,
}: {
  n: number;
  test: Test;
  /** where this test's per-language drafts are kept */
  slot: string;
  /** where the last build's files of this test are served whole */
  files: string;
  /** what the last build made of it, if it has been built */
  build: TestBuild | undefined;
  /** a build that includes this test is running */
  building: boolean;
  /** any build is running, so another cannot start */
  locked: boolean;
  /** why the last build stopped, when it was of this test alone */
  failed: string;
  /** false when no reference solution has been written yet */
  hasSolution: boolean;
  /** the list keeps which are open: its samples, to begin with */
  open: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<Test>) => void;
  /** runs this test alone on the judge */
  onRun: () => void;
  /** another like it, under it; absent when the plan is full */
  onCopy?: () => void;
  onRemove: () => void;
  /** opens the section the reference solution is written in */
  onSolution: () => void;
}) {
  const mod = useModKey();
  const scripted = test.origin === "script";
  const fromSolution = test.answer === "solution";
  const printed = scripted && build && build.inputBytes > 0 ? build.input : "";
  const ran = printed !== "";
  const input = scripted ? printed : test.input;
  const answer = fromSolution ? (build?.answer ?? null) : test.expected;
  const empty = !(scripted ? test.code : test.input).trim();
  const stale = !!build?.stale;
  const tooLong = tooLongForSample(test, build);
  const runnable = !locked && !empty;

  /* it reads the same while it runs: the row and the ring say so, and a wider word would move the rest */
  const run = (
    <span className="tst__run">
      <BarButton on onClick={onRun} disabled={!runnable} title={`runs this test alone · ${mod} enter`}>
        run
      </BarButton>
    </span>
  );
  const way = (
    <div className="tst__way">
      <span className="mono dim">Input</span>
      <Segmented
        options={ORIGINS}
        value={scripted ? "script" : "manual"}
        label={originLabel}
        onChange={(origin: Origin) =>
          onChange(
            // a script nobody has written starts from today's starter, which says what `rnd` can do
            origin === "script" && isStarter("generator", test.code)
              ? { origin, code: starterOf("generator", test.lang) }
              : { origin },
          )
        }
      />
    </div>
  );

  const seed = (
    <div className="tst__seed" title="rnd gives the same values on every run, until its seed changes">
      <label>
        <span className="mono dim">Seed</span>
        <TextField
          variant="mono"
          inputMode="numeric"
          value={test.seed}
          onChange={(v) => onChange({ seed: seedOf(v) })}
          placeholder="auto"
        />
      </label>
      <TextButton onClick={() => onChange({ seed: randomSeed() })}>random</TextButton>
    </div>
  );

  /* an open test's line stays in view while its contents scroll under it, so closing it there first
     goes back up to where it belongs: the line keeps its place on screen */
  const row = useRef<HTMLDivElement>(null);
  const fold = () => {
    const line = row.current?.getBoundingClientRect().top ?? 0;
    const test = row.current?.parentElement;
    const top = test ? test.getBoundingClientRect().top + test.clientTop : 0;
    if (open && top < line) window.scrollBy({ top: top - line, behavior: "instant" });
    onToggle();
  };

  /* the script's editor answers the same keys itself */
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
    e.preventDefault();
    if (runnable) onRun();
  };

  return (
    <div id={`test-${test.id}`} className="case" data-open={open || undefined}>
      <div className="tst__row" ref={row}>
        <button
          type="button"
          className="case__line"
          data-live
          aria-expanded={open}
          aria-label={`${open ? "Collapse" : "Expand"} test ${n}`}
          aria-describedby={`about-${test.id} result-${test.id}`}
          onClick={fold}
        >
          <span className="mono dim">{String(n).padStart(2, "0")}</span>
          <span className="mono plain tst__in" id={`about-${test.id}`}>
            {input.trim() ? (
              <span className="tst__file">{testLine(input)}</span>
            ) : (
              <span className="tst__file dim">
                {scripted ? `${languageById(test.lang).label} script` : "no input yet"}
              </span>
            )}
            {scripted && ran && <span className="case__tag">script · {size(build!.inputBytes)}</span>}
          </span>
          <span className="mono plain tst__file tst__out" data-old={(fromSolution && stale) || undefined}>
            {answer?.trim() ? testLine(answer) : <span className="dim">—</span>}
          </span>
          <span className="mono case__nums" id={`result-${test.id}`}>
            <Status build={build} building={building} failed={failed} empty={empty} />
          </span>
          <svg className="result-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden>
            <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" fill="none" />
          </svg>
        </button>
        <div className="tst__acts" role="group" aria-label={`Test ${n}`}>
          <ToggleChip
            on={test.sample}
            onChange={(sample) => onChange({ sample })}
            disabled={tooLong && !test.sample}
            hint={tooLong ? TOO_LONG : undefined}
            title="a sample is printed in the statement as a worked example"
          >
            sample
          </ToggleChip>
          <IconButton icon="duplicate" label={`Duplicate test ${n}`} onClick={() => onCopy?.()} disabled={!onCopy} />
          <ConfirmButton
            icon="delete"
            title={`Delete test ${n}`}
            onConfirm={onRemove}
            question="Delete this test?"
            detail={`Test ${String(n).padStart(2, "0")}${test.sample ? ", a sample" : ""}.`}
            confirm="delete"
          />
        </div>
      </div>

      <Disclosure open={open}>
        <div className="case__detail" onKeyDown={onKeyDown}>
          <Busy on={building} label={`Running test ${n}`}>
            <div className="tst__pair">
              {scripted && (
                <CodeField
                  label="Test script"
                  lead={<>{way}{seed}</>}
                  kind="generator"
                  slot={`${slot}:${test.id}`}
                  lang={test.lang}
                  code={test.code}
                  onRun={runnable ? onRun : undefined}
                  actions={run}
                  onChange={onChange}
                />
              )}
              <div className="tst__col">
                {scripted ? (
                  <>
                    <div className="tst__way">
                      <span className="mono dim">What it prints</span>
                    </div>
                    {ran ? (
                      <Printed by="the script" text={printed} bytes={build!.inputBytes} href={`${files}/input`} stale={stale} />
                    ) : (
                      <Pending>Run the test to see the input your script prints.</Pending>
                    )}
                  </>
                ) : (
                  <>
                    {way}
                    <TextArea
                      rows={5}
                      variant="mono"
                      aria-label="Test input"
                      value={test.input}
                      onChange={(v) => onChange({ input: v })}
                      placeholder="Type or paste exactly what a solution will read"
                    />
                  </>
                )}
              </div>
              <div className="tst__col">
                <div className="tst__way">
                  <span className="mono dim">Expected output</span>
                  <Segmented
                    options={ANSWERS}
                    value={test.answer}
                    label={(v) => (v === "solution" ? "from solution" : "typed")}
                    onChange={(v) => onChange({ answer: v })}
                  />
                  {!scripted && run}
                </div>
                {!fromSolution ? (
                  <TextArea
                    rows={5}
                    variant="mono"
                    aria-label="Expected output"
                    value={test.expected}
                    onChange={(v) => onChange({ expected: v })}
                    placeholder="Type or paste the right answer to this input"
                  />
                ) : answer !== null ? (
                  <Printed
                    by="your solution"
                    text={answer}
                    bytes={build!.answerBytes}
                    href={`${files}/answer`}
                    stale={stale}
                  />
                ) : hasSolution ? (
                  <Pending>
                    {testState(build) === "failed"
                      ? "The last run gave no answer. The reason is below."
                      : "Run the test and your reference solution fills this in."}
                  </Pending>
                ) : (
                  <Pending>
                    Your reference solution fills this in, once there is one.{" "}
                    <TextButton onClick={onSolution}>write it →</TextButton>
                  </Pending>
                )}
              </div>
            </div>
            <Report test={test} build={build} failed={failed} files={files} />
          </Busy>
          {test.sample && (
            <label className="tst__field">
              <span className="mono dim">Explanation, printed under the sample (optional)</span>
              <TextArea
                rows={2}
                value={test.note}
                onChange={(v) => onChange({ note: v })}
                placeholder="Why this input gives this output"
              />
            </label>
          )}
        </div>
      </Disclosure>
    </div>
  );
}

/**
 * What a program printed, as the last run left it. Its label is where the pane
 * says that something has changed since, so that saying it moves nothing.
 */
function Printed({ by, text, bytes, href, stale = false }: {
  by: string;
  text: string;
  bytes: number;
  href: string;
  stale?: boolean;
}) {
  return (
    <div className="tst__shown" data-old={stale || undefined}>
      <DataPane
        label={stale ? "from the last run" : `printed by ${by}`}
        text={text}
        bytes={bytes}
        href={href}
        limit={JUDGE.sampleBytes}
        empty="(nothing)"
        inPage
      />
    </div>
  );
}

const Pending = ({ children }: { children: ReactNode }) => (
  <p className="mono dim plain tst__pending">{children}</p>
);

/** Why a test did not pass, in full, beside what the solution printed where that is the reason. */
function Report({ test, build, failed, files }: { test: Test; build: TestBuild | undefined; failed: string; files: string }) {
  if (!failed && testState(build) !== "failed") return null;
  const said = (failed || build?.fault || build?.message || "").trim();
  const wrong = !failed && build?.verdict === "WA";
  const why = !wrong
    ? said
      ? ""
      : `The reference solution got ${verdictLabel(build!.verdict as VerdictCode).toLowerCase()}.`
    : test.answer === "solution"
      ? "The checker turned down the reference solution’s own output."
      : "The reference solution printed something else. Correct whichever is wrong.";
  const output = wrong && test.answer === "custom" ? build!.output : null;
  return (
    <div className="tst__pair tst__report" role="status">
      <div className="tst__col">
        {why && <p className="tst__why">{why}</p>}
        {said && (
          <pre className="mono acc strip__pre" aria-label="Run report">
            {said}
          </pre>
        )}
      </div>
      {output !== null && (
        <div className="tst__col">
          <Printed by="your solution instead" text={output} bytes={build!.outputBytes} href={`${files}/output`} />
        </div>
      )}
    </div>
  );
}

/** What stopped a test, opening with the word that matters, as a narrow column cuts the rest. */
const short = (said: string | null | undefined) => firstLine(said).replace(/^the (?:reference|test) (?=solution|script)/, "");

/** How the test stands, in a word or two; `Report` has the rest. */
function Status({
  build,
  building,
  failed,
  empty,
}: {
  build: TestBuild | undefined;
  building: boolean;
  failed: string;
  /** there is nothing to run yet */
  empty: boolean;
}) {
  if (building) return <span className="plain case__busy">running…</span>;
  if (failed) return <span className="acc plain">{short(failed)}</span>;
  if (testState(build) === "waiting")
    return <span className="dim plain">{empty ? "empty" : build ? "changed · run again" : "not run"}</span>;
  if (build!.verdict)
    return (
      <>
        <VerdictMark code={build!.verdict as VerdictCode} />
        <span className={build!.verdict === "AC" ? "dim plain" : "acc plain"}>
          {build!.verdict === "AC"
            ? `${build!.ms} ms`
            : short(build!.message) || verdictLabel(build!.verdict as VerdictCode).toLowerCase()}
        </span>
      </>
    );
  return <span className="acc plain">{short(build!.fault || build!.message) || "no result"}</span>;
}
