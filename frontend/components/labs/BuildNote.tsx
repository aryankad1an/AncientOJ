"use client";

import { TextButton } from "../ui";
import { useBuild, type Build } from "@/lib/projects";
import { useUrlState } from "@/lib/urlstate";

/** What each step of a build is doing, as the strip says it. */
const STEPS: Record<string, string> = {
  generate: "running the test scripts",
  answer: "running the reference solution",
  judge: "judging the reference solution",
};

/** What a running build is doing, for the bar of the section that started it. */
export const buildStep = (build: Build) =>
  `${STEPS[build.step] ?? "building"} · ${build.done} of ${build.of}`;

/**
 * Where the project's build stands, under the bar of the section that started
 * it: why it stopped, or, with `tally`, what it is doing and how the solution
 * did. In the list of tests, a build of one test says so on that test.
 */
export function BuildNote({ id, tally = false }: { id: string; tally?: boolean }) {
  const { build, error, running, only } = useBuild(id);
  const { set } = useUrlState();

  if (!tally && (running || only)) return null;

  if (error)
    return (
      <div className="strip">
        <span className="mono acc">{error}</span>
      </div>
    );
  if (running)
    return (
      <div className="strip">
        <span className="mono dim">
          {buildStep(build)}
        </span>
      </div>
    );
  if (build.state === "failed")
    return (
      <div className="strip">
        <pre className="mono acc strip__pre">{build.message}</pre>
      </div>
    );
  if (tally && build.state === "done") {
    const judged = build.tests.filter((t) => t.verdict && !t.stale);
    const ok = judged.filter((t) => t.verdict === "AC").length;
    return (
      <div className="strip">
        <span className="mono bld" data-ok={judged.length ? ok === judged.length : undefined}>
          {judged.length === 0
            ? build.tests.some((t) => t.stale)
              ? "edited since the last build"
              : "the last build judged no tests"
            : `accepted on ${ok} of ${judged.length} ${judged.length === 1 ? "test" : "tests"}`}
        </span>
        <TextButton onClick={() => set({ tab: "tests" })}>see the tests →</TextButton>
      </div>
    );
  }
  return null;
}
