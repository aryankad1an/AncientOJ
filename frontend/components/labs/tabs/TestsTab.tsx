"use client";

import { useEffect, useState } from "react";
import { AddRow, BarButton, SectionBar, Segmented, TextButton } from "../../ui";
import { BuildNote, buildStep } from "../BuildNote";
import { TestRow } from "../TestRow";
import { LABS, isStarter, starterOf, test as newTest, type Test } from "@/lib/labs";
import { openTests, patchProject, startBuild, useBuild, type Project } from "@/lib/projects";

/**
 * The test set. One list: a sample is a test that is also printed in the
 * statement, marked as one on its own row rather than kept in a second list
 * that could disagree with this one.
 */
export function TestsTab({ project, target }: { project: Project; target?: { id: string } | null }) {
  const { tests, solution } = project;
  const room = Math.max(0, LABS.maxTests - tests.length);
  const hasSolution = !isStarter("solution", solution.code);
  const samples = tests.filter((t) => t.sample).length;
  const { build, tests: built, running, only, error } = useBuild(project.id);
  const needsWork = tests.filter((t) => {
    const b = built[t.id];
    return !b || b.stale || b.valid !== true || b.answer === null || b.verdict !== "AC";
  });
  const [filter, setFilter] = useState<"all" | "samples" | "needs work">("all");
  /* a test fixed while the list shows what needs work stays until the list is asked for again,
     rather than going from under the reader */
  const [listed, setListed] = useState<ReadonlySet<string>>(new Set());
  const show = (next: typeof filter) => {
    setFilter(next);
    setListed(new Set(next === "needs work" ? needsWork.map((t) => t.id) : []));
  };
  const visible = tests.filter(
    (t) =>
      filter === "all" ||
      (filter === "samples" ? t.sample : needsWork.includes(t) || listed.has(t.id)),
  );

  /* the samples stand open, since they are what the statement prints; the rest open when asked,
     and stay as they were left when the section is come back to */
  const [open, setOpen] = useState<ReadonlySet<string>>(() => {
    const first = new Set(openTests.get(project.id) ?? tests.filter((t) => t.sample).map((t) => t.id));
    return target ? first.add(target.id) : first;
  });
  useEffect(() => {
    openTests.set(project.id, open);
  }, [project.id, open]);
  /* a test jumped to goes to the top; one just added only comes into view, with the rest above it */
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
    row?.querySelector<HTMLElement>(".case__line")?.focus({ preventScroll: true });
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

  const add = () => {
    const made = newTest({ code: starterOf("generator", "cpp20") });
    show("all");
    setFocus({ id: made.id, added: true });
    setOpen((was) => new Set(was).add(made.id));
    setTests([...tests, made]);
  };

  return (
    <>
      <SectionBar
        label="Tests"
        actions={
          <BarButton
            on
            onClick={() => void startBuild(project.id)}
            disabled={running || tests.length === 0}
          >
            {running && !only ? "building…" : "build all"}
          </BarButton>
        }
        meta={
          running && !only
            ? buildStep(build)
            : `${tests.length} of ${LABS.maxTests} · ${samples} ${samples === 1 ? "sample" : "samples"}${
                build.state === "idle" || tests.length === 0
                  ? ""
                  : needsWork.length === 0
                    ? " · built"
                    : ` · ${needsWork.length} to fix`
              }`
        }
      />

      <BuildNote id={project.id} />
      {!samples && tests.length > 0 && (
        <p className="strip mono plain">
          Select “show as sample” on at least one test to include it in the statement.
        </p>
      )}

      <div className="tst">
        {!!tests.length && (
          <div className="tst__tools">
            <Segmented
              options={["all", "samples", "needs work"] as const}
              value={filter}
              onChange={show}
              label={(v) =>
                `${v} · ${v === "all" ? tests.length : v === "samples" ? samples : needsWork.length}`
              }
            />
            {visible.some((t) => open.has(t.id)) && (
              <TextButton onClick={() => setOpen(new Set())}>collapse all</TextButton>
            )}
          </div>
        )}
        {tests.length > 0 && !visible.length && (
          <p role="status" className="mono dim plain tst__empty">
            {filter === "samples"
              ? "Mark a test as a sample to show it in the statement."
              : "All tests passed."}{" "}
            <TextButton onClick={() => show("all")}>show all</TextButton>
          </p>
        )}
        {tests.map(
          (t, i) =>
            visible.includes(t) && (
              <TestRow
                key={t.id}
                n={i + 1}
                test={t}
                slot={`${project.id}:test`}
                build={built[t.id]}
                building={running && (!only || only.includes(t.id))}
                locked={running}
                failed={only?.includes(t.id) ? error || (build.state === "failed" && build.message) || "" : ""}
                hasSolution={hasSolution}
                open={open.has(t.id)}
                onToggle={() => toggle(t.id)}
                onChange={(patch) => patchTest(t.id, patch)}
                onRun={() => void startBuild(project.id, [t.id])}
                onRemove={() => setTests(tests.filter((x) => x.id !== t.id))}
              />
            ),
        )}

        {tests.length === 0 && (
          <p className="mono dim plain tst__empty">
            Add a test with typed input or a script. Mark at least one as a sample for the statement.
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
