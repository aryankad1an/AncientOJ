"use client";

import { firstLine } from "@/lib/firstline";
import { BarButton, Busy, ConfirmButton, Disclosure, Segmented, TextArea, ToggleChip, VerdictMark } from "../ui";
import { CodeField } from "./CodeField";
import { isStarter, originLabel, starterOf, testSize, type Origin, type Test } from "@/lib/labs";
import { kb } from "@/lib/files";
import { languageById, type VerdictCode } from "@/lib/content";
import type { TestBuild } from "@/lib/projects";

const WAYS = ["manual", "script"] as const;
const ANSWERS = ["solution", "custom"] as const;

/** One test: a line always, the file on demand. */
export function TestRow({
  n,
  test,
  slot,
  build,
  building,
  locked,
  failed,
  hasSolution,
  open,
  onToggle,
  onChange,
  onRun,
  onRemove,
}: {
  n: number;
  test: Test;
  /** where this test's per-language drafts are kept */
  slot: string;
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
  /** builds this test alone on the judge */
  onRun: () => void;
  onRemove: () => void;
}) {
  const scripted = test.origin === "script";
  const fromSolution = test.answer === "solution";
  const printed = scripted && build && build.inputBytes > 0 ? build.input : "";
  const ran = printed !== "";
  const said = (failed || (build && !build.stale ? build.fault || build.message : "") || "").trim();

  const way = (
    <div className="tst__way">
      <span className="mono dim">Input</span>
      <Segmented
        options={WAYS}
        value={scripted ? "script" : "manual"}
        onChange={(v) =>
          onChange(
            // a script nobody has written starts from today's starter, which says what `rnd` can do
            v === "script" && isStarter("generator", test.code)
              ? { origin: v as Origin, code: starterOf("generator", test.lang) }
              : { origin: v as Origin },
          )
        }
      />
    </div>
  );

  return (
    <div id={`test-${test.id}`} className="case" data-open={open || undefined}>
      <button
        type="button"
        className="case__line"
        data-live
        aria-expanded={open}
        aria-label={`${open ? "Collapse" : "Expand"} test ${n}`}
        aria-describedby={`result-${test.id}`}
        onClick={onToggle}
      >
        <span className="mono dim">#{String(n).padStart(2, "0")}</span>
        <span className="mono">{originLabel(test.origin)}</span>
        {test.sample && <span className="mono case__tag">sample</span>}
        <span className="mono dim plain">
          {scripted && !ran
            ? `${languageById(test.lang).label} · not run yet`
            : scripted
              ? // a long file comes cut short, and its lines cannot be counted from what came
                build!.inputBytes > printed.length
                ? kb(build!.inputBytes)
                : testSize(printed)
              : testSize(test.input)}
        </span>
        <span className="mono case__nums" id={`result-${test.id}`}>
          <Status test={test} build={build} building={building} failed={failed} />
        </span>
        <svg className="result-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden>
          <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" fill="none" />
        </svg>
      </button>

      <Disclosure open={open}>
        <div className="case__detail">
          {said.includes("\n") && <pre className="mono acc strip__pre" aria-label="Build report">{said}</pre>}
          <Busy on={building} label={`Building test ${n}`}>
            <div className="tst__pair">
              {scripted && (
                <CodeField
                  label="Test script"
                  lead={way}
                  kind="generator"
                  slot={`${slot}:${test.id}`}
                  lang={test.lang}
                  code={test.code}
                  onRun={locked ? undefined : onRun}
                  actions={
                    <BarButton
                      on
                      onClick={onRun}
                      disabled={locked || !test.code.trim()}
                      title="runs the script on the judge; what it prints is this test's input"
                    >
                      {ran ? "run again" : "run"}
                    </BarButton>
                  }
                  onChange={onChange}
                />
              )}
              <div className="tst__col">
                {scripted ? (
                  <>
                    <div className="tst__way">
                      <span className="mono dim">Printed input</span>
                      {ran && build!.inputBytes > printed.length && (
                        <span className="mono dim plain">
                          first {kb(printed.length)} of {kb(build!.inputBytes)}
                        </span>
                      )}
                    </div>
                    {ran ? (
                      <pre className="mono pipe__out" aria-label="What the script prints">
                        <code>{printed}</code>
                      </pre>
                    ) : (
                      <p className="mono dim plain tst__pending">Run the script to see the file it prints.</p>
                    )}
                  </>
                ) : (
                  <>
                    {way}
                    <label className="tst__field">
                      <span className="sr-only">Test input</span>
                      <TextArea
                        rows={5}
                        variant="mono"
                        value={test.input}
                        onChange={(v) => onChange({ input: v })}
                        placeholder="Enter test input"
                      />
                    </label>
                  </>
                )}
              </div>
              <div className="tst__col">
                <div className="tst__way">
                  <span className="mono dim">Expected output</span>
                  <Segmented
                    options={ANSWERS}
                    value={test.answer}
                    onChange={(v) => onChange({ answer: v as Test["answer"] })}
                  />
                </div>

                {fromSolution ? (
                  build?.answer != null && !build.stale ? (
                    <div className="tst__field">
                      <pre className="mono pipe__out" data-ran aria-label="What the reference solution prints">
                        <code>{build.answer}</code>
                      </pre>
                      {build.answerBytes > build.answer.length && (
                        <span className="mono dim plain">
                          The first {kb(build.answer.length)} of {kb(build.answerBytes)}.
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="mono dim plain tst__pending">
                      {hasSolution
                        ? "Build this test to see the reference solution’s output."
                        : "Write a reference solution or choose Custom to enter the answer."}
                    </p>
                  )
                ) : (
                  <label className="tst__field">
                    <span className="sr-only">Expected output</span>
                    <TextArea
                      rows={5}
                      variant="mono"
                      value={test.expected}
                      onChange={(v) => onChange({ expected: v })}
                      placeholder="Enter expected output"
                    />
                  </label>
                )}
              </div>
            </div>
          </Busy>
          <div className="tst__way tst__acts">
            <ToggleChip
              on={test.sample}
              onChange={(v) => onChange({ sample: v })}
              title="a sample is printed in the statement as a worked example"
            >
              show as sample
            </ToggleChip>
            {!scripted && (
              <BarButton onClick={onRun} disabled={locked || !test.input.trim()}>
                build this test
              </BarButton>
            )}
            <ConfirmButton
              onConfirm={onRemove}
              question="Remove this test?"
              detail={`Test ${String(n).padStart(2, "0")}${test.sample ? ", a sample" : ""}.`}
            >
              remove test
            </ConfirmButton>
          </div>
          {test.sample && (
            <label className="tst__field">
              <span className="mono dim">Sample explanation (optional)</span>
              <TextArea
                rows={2}
                value={test.note}
                onChange={(v) => onChange({ note: v })}
                placeholder="Explain how the input leads to this output."
              />
            </label>
          )}
        </div>
      </Disclosure>
    </div>
  );
}

/**
 * Where the test stands, the most pressing first: building, never built,
 * edited since, the build's fault, how the solution did, or valid.
 */
function Status({
  test,
  build,
  building,
  failed,
}: {
  test: Test;
  build: TestBuild | undefined;
  building: boolean;
  failed: string;
}) {
  if (building) return <span className="plain case__busy">building…</span>;
  if (failed) return <span className="acc plain">{firstLine(failed)}</span>;
  if (!build)
    return (
      <span className="dim plain">
        {test.origin === "script" && !test.code.trim() ? "no script yet" : "not built"}
      </span>
    );
  if (build.stale) return <span className="dim plain">Edited · rebuild</span>;
  if (build.valid === false) return <span className="acc plain">{firstLine(build.fault) || "Invalid input"}</span>;
  if (build.verdict)
    return (
      <>
        <VerdictMark code={build.verdict as VerdictCode} />
        {build.verdict !== "AC" && build.message && <span className="acc plain"> {firstLine(build.message)}</span>}
        {build.verdict === "AC" && <span className="dim plain"> {build.ms} ms</span>}
      </>
    );
  if (build.message) return <span className="acc plain">{firstLine(build.message)}</span>;
  return <span className="dim plain">{build.valid ? "valid input, no verdict" : "not validated"}</span>;
}
