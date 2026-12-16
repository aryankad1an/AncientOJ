"use client";

import {
  BarButton,
  CollapseButton,
  ConfirmButton,
  Disclosure,
  Segmented,
  TextArea,
  ToggleChip,
  VerdictMark,
} from "../ui";
import { CodeField } from "./CodeField";
import {
  isStarter,
  originLabel,
  starterOf,
  testSize,
  type Origin,
  type Test,
} from "@/lib/labs";
import { kb } from "@/lib/files";
import type { VerdictCode } from "@/lib/content";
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

  return (
    <div className="case" data-open={open || undefined}>
      <div
        className="case__line"
        data-live
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle();
          }
        }}
      >
        <span className="mono dim">#{String(n).padStart(2, "0")}</span>
        <span className="mono">{originLabel(test.origin)}</span>
        {test.sample && <span className="mono case__tag">sample</span>}
        <span className="mono dim plain">
          {scripted && !ran
            ? `${test.lang} · not run yet`
            : scripted
              ? `${testSize(printed)}${build!.inputBytes > printed.length ? ` · ${kb(build!.inputBytes)} in all` : ""}`
              : testSize(test.input)}
        </span>
        <span className="mono case__nums">
          <Status test={test} build={build} building={building} />
        </span>
        <CollapseButton open={open} onToggle={onToggle} label={`test ${n}`} />
      </div>

      <Disclosure open={open}>
        <div className="case__detail">
          <div className="tst__way">
            <span className="mono dim">where the file comes from</span>
            <Segmented
              options={WAYS}
              value={scripted ? "script" : "manual"}
              onChange={(v) =>
                onChange(
                  // a script with nothing in it starts from the function, not a blank pane
                  v === "script" && test.code.trim() === ""
                    ? { origin: v as Origin, code: starterOf("generator", test.lang) }
                    : { origin: v as Origin },
                )
              }
            />
            <ToggleChip
              on={test.sample}
              onChange={(v) => onChange({ sample: v })}
              title="a sample is printed in the statement as a worked example"
            >
              sample
            </ToggleChip>
          </div>

          {scripted ? (
            /* the script, the run, then the file it printed: the same input a
               written test types out, filled by the program rather than by hand */
            <div className="pipe">
              <CodeField
                label="Test script"
                caption="test script"
                kind="generator"
                slot={`${slot}:${test.id}`}
                lang={test.lang}
                code={test.code}
                onRun={onRun}
                onChange={onChange}
              />

              <div className="pipe__to">
                <span className="mono dim plain">stdout is redirected to the input</span>
                <BarButton
                  on
                  onClick={onRun}
                  disabled={building}
                  title="runs the script on the judge, with this test's own seed"
                >
                  {building ? "running…" : ran ? "run again" : "run"}
                </BarButton>
              </div>

              <div className="tst__field">
                <span className="mono dim">
                  input
                  {ran && (
                  <span className="plain tst__note">
                    {build!.inputBytes > printed.length
                      ? `the first ${kb(printed.length)} of ${kb(build!.inputBytes)}`
                      : "what the run printed"}
                  </span>
                )}
                </span>
                {ran ? (
                  <pre className="mono pipe__out" data-ran>
                    <code>{printed}</code>
                  </pre>
                ) : (
                  <div className="pipe__out">
                    <span className="mono dim plain">
                      {isStarter("generator", test.code)
                        ? "Write the script, then run it to see the file it prints."
                        : "Run the script to see the file it prints."}
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <label className="tst__field">
              <span className="mono dim">input</span>
              <TextArea
                rows={5}
                variant="mono"
                value={test.input}
                onChange={(v) => onChange({ input: v })}
                placeholder="the test file itself"
              />
            </label>
          )}

          <div className="tst__way">
            <span className="mono dim">expected answer</span>
            <Segmented
              options={ANSWERS}
              value={test.answer}
              onChange={(v) => onChange({ answer: v as Test["answer"] })}
            />
          </div>

          {fromSolution ? (
            build?.answer != null && !build.stale ? (
              <div className="tst__field">
                <span className="mono dim">
                  what the reference solution prints
                  {build.answerBytes > build.answer.length && (
                    <span className="plain tst__note">
                      the first {kb(build.answer.length)} of {kb(build.answerBytes)}
                    </span>
                  )}
                </span>
                <pre className="mono pipe__out" data-ran>
                  <code>{build.answer}</code>
                </pre>
              </div>
            ) : (
              <p className="mono dim plain tst__pending">
                {hasSolution
                  ? "build to see what the reference solution prints on this input"
                  : "no reference solution yet — write one, or type the answer here instead"}
              </p>
            )
          ) : (
            <label className="tst__field">
              <span className="mono dim">the answer this test expects</span>
              <TextArea
                rows={5}
                variant="mono"
                value={test.expected}
                onChange={(v) => onChange({ expected: v })}
                placeholder="what a correct solution prints"
              />
            </label>
          )}

          {test.sample && (
            <label className="tst__field">
              <span className="mono dim">note, printed under the sample</span>
              <TextArea
                rows={2}
                value={test.note}
                onChange={(v) => onChange({ note: v })}
                placeholder="Why this answer is the answer."
              />
            </label>
          )}

          <div className="tst__acts">
            <ConfirmButton
              onConfirm={onRemove}
              question="Remove this test?"
              detail={`Test ${String(n).padStart(2, "0")}${test.sample ? ", a sample" : ""}.`}
            >
              remove test
            </ConfirmButton>
          </div>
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
}: {
  test: Test;
  build: TestBuild | undefined;
  building: boolean;
}) {
  if (building) return <span className="dim plain">building…</span>;
  if (!build)
    return (
      <span className="dim plain">
        {test.origin === "script" && isStarter("generator", test.code) ? "no script yet" : "not built"}
      </span>
    );
  if (build.stale) return <span className="dim plain">stale: edited since the build</span>;
  if (build.valid === false) return <span className="acc plain">{build.fault}</span>;
  if (build.verdict)
    return (
      <>
        <VerdictMark code={build.verdict as VerdictCode} />
        {build.verdict !== "AC" && build.message && (
          <span className="acc plain"> {build.message}</span>
        )}
        {build.verdict === "AC" && <span className="dim plain"> {build.ms} ms</span>}
      </>
    );
  if (build.message) return <span className="acc plain">{build.message}</span>;
  return <span className="dim plain">{build.valid ? "valid input, no verdict" : "not validated"}</span>;
}
