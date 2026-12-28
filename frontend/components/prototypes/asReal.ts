import type { Test } from "@/lib/labs";
import type { TestBuild } from "@/lib/projects";
import type { T } from "./model";

/** A made-up test as the service holds one, so that the real page's own parts can show it. */
export const asTest = (t: T): Test => ({
  id: t.id, sample: t.sample, input: t.input, expected: t.expected, note: t.note, lang: t.lang, code: t.code, seed: t.seed,
  origin: t.origin === "script" ? "script" : "manual",
  answer: t.answer === "typed" ? "custom" : "solution",
});

/** What the last run made of it; nothing for one that was never run. */
export function asBuild(t: T): TestBuild | undefined {
  if (t.look === "empty" || (t.look === "waiting" && !t.ms)) return undefined;
  const over = t.look === "stopped";
  const typed = t.answer === "typed";
  return {
    id: t.id, stale: t.look === "waiting", valid: true, fault: null, ms: t.ms, memoryKb: 3800,
    input: t.input, inputBytes: t.inputBytes,
    output: over ? null : t.output, outputBytes: t.outputBytes,
    answer: over ? null : typed ? t.expected : t.output, answerBytes: typed ? t.expected.length : t.outputBytes,
    verdict: over ? "TLE" : t.look === "wrong" ? "WA" : "AC",
    message: over ? `the reference solution went ${t.said}` : null,
  };
}

/** An edit made with the real page's parts, as the made-up set keeps it. */
export const asPatch = ({ origin, answer, ...same }: Partial<Test>): Partial<T> => ({
  ...same,
  ...(origin && { origin: origin === "script" ? "script" : "typed" }),
  ...(answer && { answer: answer === "custom" ? "typed" : "solution" }),
});
