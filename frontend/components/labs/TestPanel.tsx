"use client";

import { type KeyboardEvent, type ReactNode } from "react";
import { firstLine } from "@/lib/firstline";
import {
  BarButton,
  Busy,
  ConfirmButton,
  DataPane,
  Glide,
  IconButton,
  Segmented,
  SplitPane,
  Spot,
  StateBox,
  TextArea,
  TextButton,
  TextField,
  ToggleChip,
  VerdictMark,
  spot,
  tip,
  useModKey,
  useReadOnly,
  type Why,
} from "../ui";
import { CodeField } from "./CodeField";
import type { Shelf } from "./LabTemplates";
import type { Listed } from "./TestStrip";
import { LAB_LIMITS, fullName, isStarter, originLabel, randomSeed, seedOf, starterOf, type Origin, type Test } from "@/lib/labs";
import { size } from "@/lib/bytes";
import { JUDGE, verdictLabel, type VerdictCode } from "@/lib/content";
import { failureOf, printedOther, testState, tooLongForSample, whyFailed, type TestBuild } from "@/lib/projects";

const ORIGINS = ["manual", "script"] as const;
const ANSWERS = ["solution", "custom"] as const;
const TOO_LONG = `too long to be a sample: its files may be ${size(JUDGE.sampleBytes)} at most`;

type Props = Listed & {
  /** where this test's per-language drafts are kept */
  slot: string;
  /** where the last build's files of this test are served whole */
  files: string;
  /** any build is running, so another cannot start */
  locked: boolean;
  /** why no more tests fit, once none do */
  full: Why;
  /** false when no reference solution has been written yet */
  hasSolution: boolean;
  /** the program that decides every verdict here, by name */
  checker: string;
  /** the scripts one can start from */
  templates: Shelf;
  onChange: (patch: Partial<Test>) => void;
  /** a script was just asked for, so it is there to be written */
  onScript: () => void;
  /** runs this test alone on the judge */
  onRun: () => void;
  /** another like it, after it */
  onCopy: () => void;
  onRemove: () => void;
  /** opens the section the reference solution, the validator or the checker is written in */
  onSolution: () => void;
  onValidator: () => void;
  onChecker: () => void;
};

/**
 * One test, open: its input and its expected output, how it was judged under
 * them, and, where a script writes the input, the script at the right.
 */
export function TestPanel(props: Props) {
  const { test, name, build, building, failed, locked, onChange, onRun } = props;
  const title = fullName(name);
  const inText = title.toLowerCase();
  const mod = useModKey();
  const readOnly = useReadOnly();
  const scripted = test.origin === "script";
  const empty = !(scripted ? test.code : test.input).trim();
  const tooLong = tooLongForSample(test, build);
  const idle = readOnly || (locked ? "wait for the run under way to finish"
    : empty && (scripted ? "write the script first" : "type the input first"));

  /* it reads the same while it runs: the ring says so, and a wider word would move the rest */
  const run = (
    <span className="tst__run" {...spot("test-run")}>
      <BarButton on onClick={onRun} disabled={idle} title={`runs this test alone · ${mod} enter`}>run</BarButton>
    </span>
  );
  /* the script's editor answers the same keys itself */
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
    e.preventDefault();
    if (!idle) onRun();
  };

  return (
    <Glide open={scripted}>
      <SplitPane
        open={scripted}
        stack
        main={
          <div className="tst__main" key={test.id} role="group" aria-label={title} onKeyDown={onKeyDown}>
            <div className="tst__head">
              <h2 className="tst__name">{title}</h2>
              <span className="mono tst__status">
                <Status build={build} building={building} failed={failed} empty={empty} />
              </span>
              <span className="tst__acts" data-glide="acts">
                <Spot name={!tooLong && "sample-toggle"}>
                  <ToggleChip
                    on={test.sample}
                    onChange={(sample) => onChange({ sample })}
                    disabled={readOnly || (tooLong && !test.sample && TOO_LONG)}
                    title={tooLong ? TOO_LONG : "a sample is printed in the statement as a worked example"}
                  >
                    sample
                  </ToggleChip>
                </Spot>
                <IconButton icon="duplicate" label={`Duplicate ${inText}`} onClick={props.onCopy} disabled={props.full} />
                <ConfirmButton
                  icon="delete"
                  title={`Delete ${inText}`}
                  onConfirm={props.onRemove}
                  question={`Delete ${inText}?`}
                  detail={test.sample ? "The statement stops printing it, and the samples after it move up by one." : "The tests after it move up by one."}
                  confirm="delete"
                />
              </span>
            </div>
            <Busy on={building} label={`Running ${inText}`}>
              <div className="tst__body">
                <div className="tst__files">
                  <Input {...props} />
                  <Expected {...props} run={!scripted && run} />
                </div>
                <div className="tst__rest" data-glide="rest">
                  <Result {...props} />
                  {test.sample && (
                    <label className="tst__field">
                      <span className="mono dim">Explanation, printed under the sample (optional)</span>
                      <TextArea rows={2} maxLength={LAB_LIMITS.note} value={test.note} onChange={(v) => onChange({ note: v })} placeholder="Why this input gives this output" />
                    </label>
                  )}
                </div>
              </div>
            </Busy>
          </div>
        }
        side={
          scripted && (
            <div className="tst__code">
              <CodeField
                key={test.id}
                label="Test script"
                lead={
                  <div className="tst__seed" {...tip("rnd gives the same values on every run, until its seed changes")}>
                    <label>
                      <span className="mono dim">Seed</span>
                      <TextField variant="mono" inputMode="numeric" value={test.seed} onChange={(v) => onChange({ seed: seedOf(v) })} placeholder="auto" />
                    </label>
                    <Spot name="seed">
                      <TextButton disabled={readOnly} onClick={() => onChange({ seed: randomSeed() })}>random</TextButton>
                    </Spot>
                  </div>
                }
                pane
                kind="generator"
                templates={props.templates}
                slot={`${props.slot}:${test.id}`}
                lang={test.lang}
                code={test.code}
                onRun={idle ? undefined : onRun}
                actions={run}
                onChange={onChange}
              />
            </div>
          )
        }
      />
    </Glide>
  );
}

/** What a solution will read: typed here, or what the script printed. */
function Input({ test, build, failed, files, onChange, onScript }: Props) {
  const crash = failureOf(test, build, failed).script;
  return (
    <div className="tst__col">
      <div className="tst__way">
        <span className="mono dim">Input</span>
        <Segmented
          options={ORIGINS}
          value={test.origin}
          disabled={useReadOnly()}
          label={originLabel}
          onChange={(origin: Origin) => {
            onChange(
              // a script nobody has written starts from today's starter, which says what `rnd` can do
              origin === "script" && isStarter("generator", test.code)
                ? { origin, code: starterOf("generator", test.lang) }
                : { origin },
            );
            if (origin === "script") onScript();
          }}
        />
      </div>
      {test.origin !== "script" ? (
        <StateBox tone={test.input.trim() ? undefined : "none"} title="No input" said="this test cannot run without one" foot>
          <TextArea
            rows={5}
            variant="mono"
            aria-label="Test input"
            value={test.input}
            onChange={(v) => onChange({ input: v })}
            placeholder="Type or paste exactly what a solution will read"
          />
        </StateBox>
      ) : build && build.inputBytes > 0 ? (
        <Printed by="the script" text={build.input} bytes={build.inputBytes} href={build.kept ? undefined : `${files}/input`} stale={build.stale} />
      ) : crash ? (
        <StateBox tone="none" title="No input" said={build?.stale ? "from the last run" : "why the script gave none:"}>
          <pre className="sbox__pre" data-old={build?.stale || undefined}>{crash}</pre>
        </StateBox>
      ) : (
        <StateBox tone="none" title="No input yet" said="run the test to see what the script prints" />
      )}
    </div>
  );
}

/** What should come out: typed here, or what the reference solution printed. */
function Expected({ test, build, failed, files, hasSolution, onChange, onSolution, run }: Props & { run: ReactNode }) {
  const readOnly = useReadOnly();
  const crash = failureOf(test, build, failed);
  const stale = !!build?.stale;
  return (
    <div className="tst__col" data-glide="expected">
      <div className="tst__way">
        <span className="mono dim">Expected output</span>
        <Segmented
          options={ANSWERS}
          value={test.answer}
          disabled={readOnly}
          label={(v) => (v === "solution" ? "from solution" : "typed")}
          onChange={(v) => onChange({ answer: v })}
        />
        {run}
      </div>
      {test.answer === "custom" ? (
        <StateBox tone={test.expected.trim() ? undefined : "waiting"} title="No output" said="type the right answer, or take it from the solution" foot>
          <TextArea
            rows={5}
            variant="mono"
            aria-label="Expected output"
            value={test.expected}
            onChange={(v) => onChange({ expected: v })}
            placeholder="Type or paste the right answer to this input"
          />
        </StateBox>
      ) : crash.solution ? (
        <Stopped said={crash.solution} stale={stale} />
      ) : build?.answer?.trim() ? (
        <Printed by={readOnly ? "the solution" : "your solution"} text={build.answer} bytes={build.answerBytes} href={build.kept ? undefined : `${files}/answer`} stale={stale} />
      ) : (
        <StateBox
          tone="waiting"
          title="No output yet"
          said={
            test.origin !== "script" && !test.input.trim() ? "there is no input to run the solution on"
              : crash.script ? "the solution was not run, as the script gave it no input"
              : crash.validator ? "the solution was not run, as the input is not valid"
              : build?.answer != null ? "the solution printed nothing"
              : !hasSolution ? "the reference solution fills this in, once there is one"
              : testState(build) === "failed" ? "the last run gave no answer"
              : "run the test and the solution fills this in"
          }
          act={!hasSolution && <TextButton onClick={onSolution}>write it →</TextButton>}
        />
      )}
    </div>
  );
}

/** Why the reference solution printed nothing to show. */
const Stopped = ({ said, stale }: { said: string; stale: boolean }) => (
  <StateBox tone="stopped" title="No output" said={stale ? "from the last run" : "why the solution stopped:"}>
    <pre className="sbox__pre" data-old={stale || undefined}>{said}</pre>
  </StateBox>
);

/**
 * How the test went, under its two files. Whether its input is valid is what
 * the setter's validator said of it, and right or wrong is what the checker
 * said of the reference solution's output, whatever the two look like; anything
 * else that went wrong is told where it does not stand in place of a file.
 */
function Result({ test, build, failed, files, checker, onValidator, onChecker }: Props) {
  const readOnly = useReadOnly();
  const { validator, solution, rest } = failureOf(test, build, failed);
  const typed = test.answer === "custom";
  const stale = !!build?.stale;
  if (validator) {
    const no = validator === "the validator returned false";
    return (
      <StateBox
        tone="refused"
        title="Not a valid input"
        said={no ? "validator returned false" : "the validator failed on it:"}
        act={<TextButton onClick={onValidator}>open validator →</TextButton>}
      >
        {no ? (
          <div className="sbox__body">
            <p>The solution was not run on this test. Correct the input or the validator.</p>
          </div>
        ) : (
          <pre className="sbox__pre">{validator}</pre>
        )}
      </StateBox>
    );
  }
  if (!failed && build && !stale && (build.verdict === "AC" || build.verdict === "WA")) {
    const wrong = build.verdict === "WA";
    const other = typed && build.output !== null && (wrong || printedOther(build));
    return (
      <StateBox
        tone={wrong ? "wrong" : "right"}
        title={wrong ? "Wrong answer" : "Correct answer"}
        said={`checker returned ${wrong ? "false" : "true"}`}
        act={<TextButton onClick={onChecker}>open checker →</TextButton>}
      >
        {(wrong || other) && (
          <div className="sbox__body">
            <p>
              {!wrong ? `The solution printed a different answer from the one typed, and ${checker} accepted it.`
                : typed ? `Judged by ${checker}. Correct the expected output, the solution or the checker.`
                : `Judged by ${checker}, on the solution’s own output. The solution or the checker is wrong.`}
            </p>
            {other && (
              <Printed by={readOnly ? "the solution" : "your solution"} text={build.output!} bytes={build.outputBytes} href={build.kept ? undefined : `${files}/output`} />
            )}
          </div>
        )}
      </StateBox>
    );
  }
  if (typed && solution) return <Stopped said={solution} stale={stale} />;
  // a typed test with no input says so in the input's place
  if (rest === undefined || (test.origin !== "script" && !test.input.trim())) return null;
  const why = failed ? "" : whyFailed(test, build!);
  return (
    <div className="tst__report" role="status">
      {why && <p className="tst__why">{why}</p>}
      {rest && <pre className="mono acc strip__pre" aria-label="Run report">{rest}</pre>}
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
  /** where the whole file is, where Labs has it */
  href?: string;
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
        inPage
      />
    </div>
  );
}

/** What stopped a test, opening with the word that matters, as one line cuts the rest. */
const short = (said: string | null | undefined) => firstLine(said).replace(/^the (?:reference|test) (?=solution|script)/, "");

/** How the test stands, in a word or two beside its name. */
function Status({ build, building, failed, empty }: {
  build: TestBuild | undefined;
  building: boolean;
  failed: string;
  /** there is nothing to run yet */
  empty: boolean;
}) {
  if (building) return <span className="dim plain">running…</span>;
  if (failed) return <span className="acc plain">{short(failed)}</span>;
  if (testState(build) === "waiting")
    return <span className="dim plain">{empty ? "empty" : build ? "changed · run again" : "not run"}</span>;
  if (!build!.verdict) return <span className="acc plain">{short(build!.fault || build!.message) || "no result"}</span>;
  const code = build!.verdict as VerdictCode;
  return (
    <>
      <VerdictMark code={code} />
      <span className={code === "AC" ? "dim plain" : "acc plain"}>
        {code === "AC"
          // one that came with the site was never timed here
          ? build!.ms || build!.memoryKb ? `${build!.ms} ms` : ""
          : code === "WA" ? "checker returned false"
          : short(build!.message) || verdictLabel(code).toLowerCase()}
      </span>
    </>
  );
}
