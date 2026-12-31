"use client";

import { TextButton } from "../ui";
import { counted } from "@/lib/counted";
import { refused, solutionStopped, useBuild, type Build, type TestBuild } from "@/lib/projects";
import { usePhone } from "@/lib/media";
import { useUrlState } from "@/lib/urlstate";

/** What each step of a build is doing, as the strip says it. */
const STEPS: Record<string, string> = {
  generate: "running the test scripts",
  validate: "checking the tests with your validator",
  answer: "running the reference solution",
  judge: "judging the reference solution",
};

/** What a running build is doing, for the bar of the section that started it. */
export const buildStep = (build: Build) =>
  `${STEPS[build.step] ?? "running"} · ${build.done} of ${build.of}`;

/**
 * Where the project's build stands, under the bar of the section that started
 * it: why it stopped, or, with `of`, what it is doing and what came of the
 * section's own part in it: the validator's word on the tests, or the verdicts.
 * An edit to the one leaves the other's standing. In the list of tests, a build
 * of one test says so on that test, and a solution that does not compile on every test.
 * On a phone `RunBar` says what is under way and what came of it, and this only why it stopped.
 */
export function BuildNote({ id, of }: { id: string; of?: "valid" | "verdict" }) {
  const { build, error, running, only } = useBuild(id);
  const { set } = useUrlState();
  const phone = usePhone();

  if (!of && (running || only)) return null;

  if (error)
    return (
      <div className="strip">
        <span className="mono acc">{error}</span>
      </div>
    );
  if (phone && of && build.state !== "failed") return null;
  if (running)
    return (
      <div className="strip">
        <span className="mono dim">
          {buildStep(build)}
        </span>
      </div>
    );
  // the tests say it themselves, where the solution's output would be
  if (build.state === "failed" && !of && solutionStopped(build.message ?? "")) return null;
  if (build.state === "failed")
    return (
      <div className="strip">
        <pre className="mono acc strip__pre">{build.message}</pre>
      </div>
    );
  if (of && build.state === "done") {
    const said = cameOf(build, of);
    return (
      <div className="strip">
        <span className="mono bld" data-ok={said.ok}>
          {said.text}
        </span>
        <TextButton onClick={() => set({ tab: "tests" })}>see the tests →</TextButton>
      </div>
    );
  }
  return null;
}

/** What came of a finished run for one part of it, and the same in as few words as a phone has room for. */
export function cameOf({ tests }: Build, of: "valid" | "verdict"): { ok?: boolean; text: string; short: string } {
  const said = of === "valid" ? validity(tests) : verdicts(tests);
  if (said) return said;
  const text = tests.some((t) => (of === "valid" ? t.staleValid : t.staleVerdict)) ? "changed since the last run"
    : of === "valid" ? "no test was checked" : "no test was judged";
  return { text, short: text.replace("since the last run", "· run again") };
}

/** What the validator said of the tests, where that still stands. */
function validity(tests: TestBuild[]) {
  const read = tests.filter((t) => !t.staleValid && (t.valid === true || refused(t)));
  const bad = read.filter(refused).length;
  if (!read.length) return null;
  return bad
    ? { ok: false, text: `${counted(bad, "test")} ${bad === 1 ? "is" : "are"} not valid`, short: `${bad} of ${read.length} not valid` }
    : { ok: true, text: read.length === 1 ? "the test is valid" : `all ${counted(read.length, "test")} are valid`, short: `${read.length} of ${read.length} valid` };
}

/** How the reference solution did, where that still stands. Those the validator turned down were not judged at all. */
function verdicts(tests: TestBuild[]) {
  const judged = tests.filter((t) => t.verdict && !t.staleVerdict);
  const ok = judged.filter((t) => t.verdict === "AC").length;
  return judged.length ? { ok: ok === judged.length, text: `accepted on ${ok} of ${counted(judged.length, "test")}`, short: `${ok} of ${judged.length} accepted` } : null;
}
