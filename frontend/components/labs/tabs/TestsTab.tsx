"use client";

import { useEffect, useState } from "react";
import { AddRow, BarButton, SectionBar, Segmented, Spot, TextButton, TextLink, spot, useReadOnly } from "../../ui";
import { BuildNote, buildStep } from "../BuildNote";
import { TestRow } from "../TestRow";
import { LABS, isStarter, newId, starterOf, test as newTest, type Origin, type Test } from "@/lib/labs";
import { cannotRun, openTests, patchProject, solutionStopped, startBuild, testState, tooLongForSample, useBuild, type Project } from "@/lib/projects";
import { useUrlState } from "@/lib/urlstate";

const FILTERS = ["all", "samples", "failed", "not run"] as const;
type Filter = (typeof FILTERS)[number];

/**
 * The test set. One list: a sample is a test that is also printed in the
 * statement, marked as one on its own row rather than kept in a second list
 * that could disagree with this one.
 */
export function TestsTab({ project, target }: { project: Project; target?: { id: string } | null }) {
  const { tests, solution } = project;
  const locked = useReadOnly();
  const room = Math.max(0, LABS.maxTests - tests.length);
  const hasSolution = !isStarter("solution", solution.code);
  const { build, tests: built, running, only, error } = useBuild(project.id);
  const { set: go } = useUrlState();
  /* a solution that does not compile stops a run of them all, and is why each has no result */
  const stop = error || (build.state === "failed" && build.message) || "";
  const stopped = (t: Test) =>
    (only ? only.includes(t.id) : solutionStopped(stop) && !built[t.id]?.verdict && !built[t.id]?.fault &&
      !!(t.origin === "script" ? t.code : t.input).trim()) ? stop : "";
  const of = (state: ReturnType<typeof testState>) => tests.filter((t) => testState(built[t.id]) === state);
  const passed = of("passed").length;
  const groups: Record<Filter, Test[]> = {
    all: tests,
    samples: tests.filter((t) => t.sample),
    failed: of("failed"),
    "not run": of("waiting"),
  };
  const samples = groups.samples.length;
  /* the one offered while the statement has none */
  const fit = tests.findIndex((t) => !tooLongForSample(t, built[t.id]));
  const [filter, setFilter] = useState<Filter>("all");
  /* a test run or fixed while the list is narrowed stays until the list is asked for again,
     rather than going from under the reader */
  const [listed, setListed] = useState<ReadonlySet<string>>(new Set());
  const show = (next: Filter) => {
    setFilter(next);
    setListed(new Set(next === "failed" || next === "not run" ? groups[next].map((t) => t.id) : []));
  };
  const visible = tests.filter((t) => groups[filter].includes(t) || listed.has(t.id));

  /* the samples stand open, since they are what the statement prints; the rest open when asked,
     and stay as they were left when the section is come back to */
  const [open, setOpen] = useState<ReadonlySet<string>>(() => {
    const first = new Set(openTests.get(project.id) ?? tests.filter((t) => t.sample).map((t) => t.id));
    return target ? first.add(target.id) : first;
  });
  useEffect(() => {
    openTests.set(project.id, open);
  }, [project.id, open]);
  /* a test jumped to goes to the top; one just added only comes into view, with the rest above it,
     and is ready to be written */
  const [focus, setFocus] = useState<{ id: string; added?: boolean } | null>(target ?? null);
  const [lastTarget, setLastTarget] = useState(target);
  if (target !== lastTarget) {
    setLastTarget(target);
    if (target) {
      setFocus(target);
      setFilter("all");
      setOpen(new Set(open).add(target.id));
    }
  }
  useEffect(() => {
    if (!focus) return;
    const row = document.getElementById(`test-${focus.id}`);
    row?.scrollIntoView({ block: focus.added ? "nearest" : "start" });
    row?.querySelector<HTMLElement>(focus.added ? "textarea" : ".case__line")?.focus({ preventScroll: true });
  }, [focus]);

  const toggle = (id: string) =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const setTests = (next: Test[]) => patchProject(project.id, { tests: next });
  const patchTest = (id: string, patch: Partial<Test>) =>
    setTests(tests.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  /** Puts a test in the list, open, with the caret in it. */
  const insert = (made: Test, at = tests.length) => {
    show("all");
    setFocus({ id: made.id, added: true });
    setOpen((was) => new Set(was).add(made.id));
    setTests([...tests.slice(0, at), made, ...tests.slice(at)]);
  };
  const add = (origin: Origin) => insert(newTest({ origin, code: starterOf("generator", "cpp20") }));
  const full = locked || (room === 0 && `a problem holds ${LABS.maxTests} tests at most`);

  return (
    <>
      <SectionBar
        label="Tests"
        actions={
          <>
            <TextLink href="/help/scripts">help with scripts</TextLink>
            <BarButton
              on
              onClick={() => void startBuild(project.id)}
              disabled={cannotRun(project, running)}
            >
              {running && !only ? "running…" : "run all"}
            </BarButton>
          </>
        }
        meta={
          running && !only
            ? buildStep(build)
            : tests.length === 0
              ? "none yet"
              : `${passed} of ${tests.length} passed`
        }
      />

      <BuildNote id={project.id} />
      {!samples && tests.length > 0 && (
        <p className="strip mono plain">
          The statement has no sample yet.{" "}
          {fit < 0 ? (
            "These tests are too long to be one, so add a small test."
          ) : (
            <TextButton disabled={locked} onClick={() => patchTest(tests[fit].id, { sample: true })}>show test {fit + 1} as one</TextButton>
          )}
        </p>
      )}

      <div className="tst">
        {!!tests.length && (
          <div className="tst__tools">
            <Spot name="test-filter">
              <Segmented
                options={FILTERS}
                value={filter}
                onChange={show}
                label={(v) => `${v} · ${groups[v].length}`}
              />
            </Spot>
            <span className="tst__end">
              {filter !== "all" && visible.length > 0 && (
                <TextButton
                  onClick={() => void startBuild(project.id, visible.map((t) => t.id))}
                  disabled={cannotRun(project, running)}
                >
                  {visible.length === 1 ? "run this one" : `run these ${visible.length}`}
                </TextButton>
              )}
              {visible.some((t) => open.has(t.id)) && (
                <TextButton onClick={() => setOpen(new Set())}>collapse all</TextButton>
              )}
            </span>
          </div>
        )}
        {tests.length > 0 && !visible.length && (
          <p role="status" className="mono dim plain tst__empty">
            {filter === "samples"
              ? "No test is shown in the statement yet. Turn on “sample” in a test’s row."
              : filter === "failed"
                ? "No test has failed."
                : "Every test has been run."}{" "}
            <TextButton onClick={() => show("all")}>show all</TextButton>
          </p>
        )}
        {visible.length > 0 && (
          <div className="tst__cols mono dim" aria-hidden>
            <span>#</span>
            <span>Input</span>
            <span>Expected output</span>
            <span>Result</span>
          </div>
        )}
        {tests.map(
          (t, i) =>
            visible.includes(t) && (
              <TestRow
                key={t.id}
                n={i + 1}
                test={t}
                slot={`${project.id}:test`}
                files={`/api/labs/projects/${project.id}/build/${t.id}`}
                build={built[t.id]}
                building={running && (!only || only.includes(t.id))}
                locked={running}
                full={full}
                failed={stopped(t)}
                hasSolution={hasSolution}
                open={open.has(t.id)}
                onToggle={() => toggle(t.id)}
                onChange={(patch) => patchTest(t.id, patch)}
                onRun={() => void startBuild(project.id, [t.id])}
                onCopy={() => insert({ ...t, id: newId(), sample: false, note: "", seed: "" }, i + 1)}
                onRemove={() => setTests(tests.filter((x) => x.id !== t.id))}
                onSolution={() => go({ tab: "solution" })}
              />
            ),
        )}

        {tests.length === 0 && (
          <p className="mono dim plain tst__empty">
            {locked && "This project has no tests. "}Each test is an input and the output it should give. Your reference solution works the
            output out, so you only write the input, or a script that prints a large one.
          </p>
        )}

        {/* the last row of the list, so it stands where a row stands; always
            shown, because an empty plan needs the way to fill it most */}
        <div className="tst__add" {...spot("add-test")}>
          <AddRow onClick={() => add("manual")} disabled={full}>
            type a test
          </AddRow>
          <AddRow onClick={() => add("script")} disabled={full}>
            generate one with a script
          </AddRow>
        </div>
      </div>
    </>
  );
}
