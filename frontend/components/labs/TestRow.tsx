// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
"use client";

import {
  BarButton,
  CollapseButton,
  ConfirmButton,
  Disclosure,
  Segmented,
  TextArea,
  ToggleChip,
} from "../ui";
import { CodeField } from "./CodeField";
import {
  isStarter,
  originLabel,
  starterOf,
  testSize,
  type Origin,
  type Test,
  type Validation,
} from "@/lib/labs";

const WAYS = ["manual", "script"] as const;
const ANSWERS = ["solution", "custom"] as const;

/** One test: a line always, the file on demand. */
export function TestRow({
  n,
  test,
  slot,
  result,
  hasSolution,
  validated,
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
  result: Validation;
  /** false when no reference solution has been written yet */
  hasSolution: boolean;
  /** false when no input format is declared, so nothing has been checked */
  validated: boolean;
  /** one test is open at a time, and the list is what knows which */
  open: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<Test>) => void;
  /** runs the script and keeps the file it prints */
  onRun: () => void;
  onRemove: () => void;
}) {
  const scripted = test.origin === "script";
  const fromSolution = test.answer === "solution";
  const ran = test.generated.trim() !== "";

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
            : testSize(scripted ? test.generated : test.input)}
        </span>
        <span className="mono case__nums">
          {scripted && !ran ? (
            <span className="dim plain">
              {isStarter("generator", test.code) ? "no script yet" : "run it to see the file"}
            </span>
          ) : !validated ? (
            /* nothing has read this file, so it is neither valid nor invalid */
            <span className="dim plain">not checked</span>
          ) : result.ok ? (
            <span className="dim plain">valid</span>
          ) : (
            <span className="acc plain">
              line {result.line} · {result.text}
            </span>
          )}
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
                /* what a run printed belongs to the script that printed it */
                onChange={(patch) => onChange({ ...patch, generated: "" })}
              />

              <div className="pipe__to">
                <span className="mono dim plain">stdout is redirected to the input</span>
                <BarButton on onClick={onRun} title="Cmd+Enter, from inside the script">
                  {ran ? "run again" : "run"}
                </BarButton>
              </div>

              <div className="tst__field">
                <span className="mono dim">
                  input
                  {ran && <span className="plain tst__note">what the run printed</span>}
                </span>
                {ran ? (
                  <pre className="mono pipe__out" data-ran>
                    <code>{test.generated}</code>
                  </pre>
                ) : (
                  <div className="pipe__out">
                    <span className="mono dim plain">
                      Run the script to see the file it prints.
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
            <p className="mono dim plain tst__pending">
              {hasSolution
                ? "the judge runs the reference solution on this input and keeps what it prints"
                : "no reference solution yet — write one, or type the answer here instead"}
            </p>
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
