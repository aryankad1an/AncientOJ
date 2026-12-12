// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
"use client";

import { useState } from "react";
import { AddRow, SectionBar } from "../../ui";
import { TestRow } from "../TestRow";
import {
  LABS,
  isStarter,
  standIn,
  starterOf,
  test as newTest,
  validate,
  type Test,
} from "@/lib/labs";
import { patchProject, type Project } from "@/lib/projects";

/** A run is repeatable: the same script, run again, prints the same file. */
const seed = (t: Test) =>
  [...`${t.id}${t.code}`].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

/**
 * The test set. One list: a sample is a test that is also printed in the
 * statement, marked as one on its own row rather than kept in a second list
 * that could disagree with this one.
 */
export function TestsTab({ project }: { project: Project }) {
  const { tests, format, bounds, sums, solution } = project;
  const room = Math.max(0, LABS.maxTests - tests.length);
  const samples = tests.filter((t) => t.sample).length;

  /* one open at a time: two long panels at once is a page nobody can scan */
  const [openId, setOpenId] = useState<string | null>(null);

  const setTests = (next: Test[]) => patchProject(project.id, { tests: next });
  const patchTest = (id: string, patch: Partial<Test>) =>
    setTests(tests.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const add = () => {
    const made = newTest({ code: starterOf("generator", "cpp20") });
    setOpenId(made.id);
    setTests([...tests, made]);
  };

  return (
    <>
      <SectionBar
        label="Tests"
        meta={`${tests.length} of ${LABS.maxTests} · ${samples} shown in the statement`}
      />

      <div className="tst">
        {tests.map((t, i) => (
          <TestRow
            key={t.id}
            n={i + 1}
            test={t}
            slot={`${project.id}:test`}
            hasSolution={!isStarter("solution", solution.code)}
            validated={format.length > 0}
            open={t.id === openId}
            onToggle={() => setOpenId((id) => (id === t.id ? null : t.id))}
            result={validate(
              t.origin === "script" ? t.generated : t.input,
              format,
              bounds,
              sums,
            )}
            onChange={(patch) => patchTest(t.id, patch)}
            /* no judge here yet, so a run stands in: a file of the declared
               shape, drawn inside the declared ranges and kept small */
            onRun={() => patchTest(t.id, { generated: standIn(format, bounds, seed(t)) })}
            onRemove={() => setTests(tests.filter((x) => x.id !== t.id))}
          />
        ))}

        {tests.length === 0 && (
          <p className="mono dim plain tst__empty">
            No tests yet. Write one out, or hand it a script.
          </p>
        )}

        {/* the last row of the list, so it stands where a row stands; always
            shown, because an empty plan needs the way to fill it most */}
        <AddRow
          onClick={add}
          disabled={room === 0}
          title={room === 0 ? `the plan holds ${LABS.maxTests} tests` : undefined}
        >
          add a test
        </AddRow>
      </div>
    </>
  );
}
