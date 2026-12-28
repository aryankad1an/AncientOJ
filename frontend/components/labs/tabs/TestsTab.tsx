"use client";

import { useEffect, useRef, useState } from "react";
import { BackLink, BarButton, SectionBar, SelectField, Spot, TextButton, TextLink, useReadOnly } from "../../ui";
import { BuildNote, buildStep } from "../BuildNote";
import { CODE } from "../CodeField";
import { shelfOf } from "../LabTemplates";
import { TestPanel } from "../TestPanel";
import { TestStrip } from "../TestStrip";
import { LABS, builtinById, isStarter, newId, starterOf, test as newTest, testNames, type Origin, type Test } from "@/lib/labs";
import { languageById } from "@/lib/content";
import { cannotRun, openTest, patchProject, solutionStopped, startBuild, testState, useBuild, type Project } from "@/lib/projects";
import { useUrlState } from "@/lib/urlstate";

/** What the strip can be narrowed to; not narrowed, it is all of them. */
const FILTERS = ["samples", "failed", "not run"] as const;
type Filter = "all" | (typeof FILTERS)[number];

/** Where the caret goes once a test is open: into what is written there, or to its square. */
type Focus = { id: string; to: "write" | "script" | "square" };

/** The program that decides every verdict, as a sentence names it. */
const checkerName = (c: Project["checker"]) =>
  c.mode === "custom" ? `your own ${languageById(c.lang).label} checker` : `the ready-made “${builtinById(c.builtin).label}” checker`;

/**
 * The test set: every test a square in the strip, and one of them open beside
 * it. One list: a sample is a test that is also printed in the statement,
 * marked as one on the test itself rather than kept in a second list that could
 * disagree with this one.
 */
export function TestsTab({ project, target }: { project: Project; target?: { id: string } | null }) {
  const { tests, solution } = project;
  const locked = useReadOnly();
  const hasSolution = !isStarter("solution", solution.code);
  const { build, tests: built, running, only, error } = useBuild(project.id);
  const { set: go } = useUrlState();
  /* a solution that does not compile stops a run of them all, and is why each has no result */
  const stop = error || (build.state === "failed" && build.message) || "";
  const stopped = (t: Test) =>
    (only ? only.includes(t.id) : solutionStopped(stop) && !built[t.id]?.verdict && !built[t.id]?.fault &&
      !!(t.origin === "script" ? t.code : t.input).trim()) ? stop : "";
  const of = (state: ReturnType<typeof testState>) => tests.filter((t) => testState(built[t.id]) === state);
  const groups: Record<Filter, Test[]> = {
    all: tests,
    samples: tests.filter((t) => t.sample),
    failed: of("failed"),
    "not run": of("waiting"),
  };
  const [filter, setFilter] = useState<Filter>("all");
  /* a test run, fixed or unmarked while the strip is narrowed stays until the strip is asked for
     again, rather than going from under the reader */
  const [listed, setListed] = useState<ReadonlySet<string>>(new Set());
  const show = (next: Filter) => {
    setFilter(next);
    setListed(new Set(next === "all" ? [] : groups[next].map((t) => t.id)));
  };

  const names = testNames(tests);
  const visible = tests.filter((t) => groups[filter].includes(t) || listed.has(t.id));
  const order = [...visible.filter((t) => t.sample), ...visible.filter((t) => !t.sample)].map((t) => ({
    test: t,
    name: names.get(t.id)!,
    build: built[t.id],
    building: running && (!only || only.includes(t.id)),
    failed: stopped(t),
  }));

  /* the section is come back to with the test that was open in it */
  const [at, setAt] = useState(() => target?.id ?? openTest.get(project.id) ?? "");
  const [focus, setFocus] = useState<Focus | null>(target ? { id: target.id, to: "script" } : null);
  const [lastTarget, setLastTarget] = useState(target);
  if (target !== lastTarget) {
    setLastTarget(target);
    if (target) {
      setAt(target.id);
      setFocus({ id: target.id, to: "script" });
      setFilter("all");
    }
  }
  const i = Math.max(0, order.findIndex((p) => p.test.id === at));
  const open = order[i];
  const [prev, next] = [order[i - 1], order[i + 1]];
  const failing = order.filter((p) => p !== open && (p.failed || testState(p.build) === "failed"));
  const nextFailed = failing.find((p) => order.indexOf(p) > i) ?? failing[0];
  const openId = open?.test.id ?? "";
  useEffect(() => {
    if (openId) openTest.set(project.id, openId);
  }, [project.id, openId]);

  /** Opens a test from its beginning, however far down the last one the page was. */
  const pick = (id: string) => {
    setAt(id);
    window.scrollTo(0, 0);
  };
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focus) return;
    const find = (what: string) => box.current?.querySelector<HTMLElement>(what);
    const into = focus.to === "square" ? null : find(CODE) ?? (focus.to === "write" ? find("[aria-label='Test input']") : null);
    if (focus.to !== "write") window.scrollTo(0, 0);
    (into ?? find("[aria-current]"))?.focus({ preventScroll: true });
  }, [focus]);

  const setTests = (next: Test[]) => patchProject(project.id, { tests: next });
  /** Puts a test in the list, open, with the caret in it. */
  const insert = (made: Test, at = tests.length) => {
    show("all");
    setTests([...tests.slice(0, at), made, ...tests.slice(at)]);
    pick(made.id);
    setFocus({ id: made.id, to: "write" });
  };
  const add = (origin: Origin) => insert(newTest({ origin, code: starterOf("generator", "cpp20") }));
  /** The one after it takes its place. */
  const remove = (id: string) => {
    setTests(tests.filter((x) => x.id !== id));
    const beside = (next ?? prev)?.test.id ?? "";
    pick(beside);
    setFocus({ id: beside, to: "square" });
  };
  const full = locked || (tests.length >= LABS.maxTests && `a problem holds ${LABS.maxTests} tests at most`);

  const adds = (
    <>
      <BarButton onClick={() => add("manual")} disabled={full} title="add a test and type its input">+ typed</BarButton>
      <Spot name="add-script">
        <BarButton onClick={() => add("script")} disabled={full} title="add a test whose input a script prints">+ script</BarButton>
      </Spot>
    </>
  );

  return (
    <>
      <SectionBar
        label="Tests"
        actions={
          <>
            <TextLink href="/help/scripts">help with scripts</TextLink>
            {nextFailed && (
              <Spot name="next-failed">
                <TextButton onClick={() => pick(nextFailed.test.id)}>next failed →</TextButton>
              </Spot>
            )}
            {filter !== "all" && visible.length > 0 && (
              <TextButton
                onClick={() => void startBuild(project.id, visible.map((t) => t.id))}
                disabled={cannotRun(project, running)}
              >
                {visible.length === 1 ? "run this one" : `run these ${visible.length}`}
              </TextButton>
            )}
            {!!tests.length && (
              <Spot name="test-filter">
                <SelectField
                  value={filter === "all" ? "" : filter}
                  options={FILTERS}
                  labels={Object.fromEntries(FILTERS.map((f) => [f, `${f} · ${groups[f].length}`]))}
                  noneLabel={`all tests · ${tests.length}`}
                  width={180}
                  onChange={(v) => show((v || "all") as Filter)}
                />
              </Spot>
            )}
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
              : `${of("passed").length} of ${tests.length} passed`
        }
      />

      <BuildNote id={project.id} />
      {tests.length === 0 ? (
        <div className="tst__none">
          <p className="mono dim plain tst__empty">
            {locked && "This project has no tests. "}Each test is an input and the output it should give. Your reference solution works the
            output out, so you only write the input, or a script that prints a large one.
          </p>
          <div className="tst__add">{adds}</div>
        </div>
      ) : (
        <div className="tst" ref={box}>
          <TestStrip tests={order} at={openId} onPick={pick} end={adds} />
          <div className="tst__open">
            {open ? (
              <TestPanel
                {...open}
                slot={`${project.id}:test`}
                files={`/api/labs/projects/${project.id}/build/${openId}`}
                locked={running}
                full={full}
                hasSolution={hasSolution}
                checker={checkerName(project.checker)}
                templates={shelfOf("generator", project)}
                onChange={(patch) => setTests(tests.map((x) => (x.id === openId ? { ...x, ...patch } : x)))}
                onScript={() => setFocus({ id: openId, to: "write" })}
                onRun={() => void startBuild(project.id, [openId])}
                onCopy={() => insert({ ...open.test, id: newId(), sample: false, note: "", seed: "" }, tests.indexOf(open.test) + 1)}
                onRemove={() => remove(openId)}
                onSolution={() => go({ tab: "solution" })}
                onChecker={() => go({ tab: "checker" })}
                turn={(prev || next) && (
                  <nav className="tst__turn" aria-label="Adjacent tests">
                    {prev && <BackLink onClick={() => pick(prev.test.id)}>{prev.name}</BackLink>}
                    {next && <BackLink dir="on" onClick={() => pick(next.test.id)}>{next.name}</BackLink>}
                  </nav>
                )}
              />
            ) : (
              <p role="status" className="mono dim plain tst__empty">
                {filter === "samples"
                  ? "No test is shown in the statement yet. Open one and turn on “sample”."
                  : filter === "failed"
                    ? "No test has failed."
                    : "Every test has been run."}{" "}
                <TextButton onClick={() => show("all")}>show all</TextButton>
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
