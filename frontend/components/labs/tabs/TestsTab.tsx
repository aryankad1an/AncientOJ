"use client";

import { useState } from "react";
import { AddRow, BarButton, SectionBar } from "../../ui";
import { SectionActions } from "../SectionActions";
import { BuildNote } from "../BuildNote";
import { TestRow } from "../TestRow";
import { LABS, isStarter, starterOf, test as newTest, type Test } from "@/lib/labs";
import { patchProject, startBuild, useBuild, type Project } from "@/lib/projects";

/**
 * The test set. One list: a sample is a test that is also printed in the
 * statement, marked as one on its own row rather than kept in a second list
 * that could disagree with this one.
 */
export function TestsTab({ project }: { project: Project }) {
  const { tests, solution } = project;
  const room = Math.max(0, LABS.maxTests - tests.length);
  const samples = tests.filter((t) => t.sample).length;
  const { build, tests: built, running } = useBuild(project.id);
  const toFix = tests.filter((t) => {
    const b = built[t.id];
    return !b || b.stale || b.valid === false || (b.verdict !== null && b.verdict !== "AC") || (!b.verdict && b.message);
  }).length;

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
      <SectionActions>
        <BarButton on onClick={() => void startBuild(project.id)} disabled={running || tests.length === 0}>
          {running ? `building ${build.done} of ${build.of}` : "build all"}
        </BarButton>
      </SectionActions>

      <SectionBar
        label="Tests"
        meta={`${tests.length} of ${LABS.maxTests} · ${samples} shown in the statement${
          build.state === "idle" ? "" : toFix === 0 ? " · built" : ` · ${toFix} to fix`
        }`}
      />

      <BuildNote id={project.id} />

      <div className="tst">
        {tests.map((t, i) => (
          <TestRow
            key={t.id}
            n={i + 1}
            test={t}
            slot={`${project.id}:test`}
            build={built[t.id]}
            building={running}
            hasSolution={!isStarter("solution", solution.code)}
            open={t.id === openId}
            onToggle={() => setOpenId((id) => (id === t.id ? null : t.id))}
            onChange={(patch) => patchTest(t.id, patch)}
            onRun={() => void startBuild(project.id, [t.id])}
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
