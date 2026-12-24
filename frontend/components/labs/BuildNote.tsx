"use client";

import { TextButton } from "../ui";
import { useBuild } from "@/lib/projects";
import { useUrlState } from "@/lib/urlstate";

/** What each step of a build is doing, as the strip says it. */
const STEPS: Record<string, string> = {
  generate: "running the test scripts",
  answer: "running the reference solution",
  judge: "judging the reference solution",
};

/**
 * Where the project's build stands, under the bar of the section that started it: what
 * it is doing, why it stopped, or, with `tally`, how the solution did.
 */
export function BuildNote({ id, tally = false }: { id: string; tally?: boolean }) {
  const { build, error, running } = useBuild(id);
  const { set } = useUrlState();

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
          {STEPS[build.step] ?? "building"} · {build.done} of {build.of}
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
            ? "the last build judged no tests"
            : `accepted on ${ok} of ${judged.length} ${judged.length === 1 ? "test" : "tests"}`}
        </span>
        <TextButton onClick={() => set({ tab: "tests" })}>see the tests →</TextButton>
      </div>
    );
  }
  return null;
}
