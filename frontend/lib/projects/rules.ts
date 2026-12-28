/**
 * What can be said about a project in the browser: which pictures it uses and
 * misses, each test's file and answer as the last build left them, and the
 * problem it would publish as. Whether it is ready is the labs service's word.
 */
import { byteLength, longerThan } from "../bytes";
import { FILES } from "../files";
import { firstLine } from "../firstline";
import { parseMarkdown, spans } from "../markdown";
import {
  type Block,
  type Checker,
  type FullProblem,
  type Resolve,
  type Sample,
  JUDGE,
  verdictLabel,
  type VerdictCode,
} from "../content";
import { builtinById, isStarter, testNames, type Test } from "../labs";
import { DOC_FIELDS, ORIGINAL, type Project } from "./model";
import type { Build, Stored, TestBuild } from "./api";

/* ------------------------------------------------------------------ files */

/** What a project's pictures take up, against what it may take up. */
export const fileRoom = (p: Project) => {
  const used = p.files.reduce((n, f) => n + f.bytes, 0);
  return { used, of: FILES.totalBytes, left: Math.max(0, FILES.totalBytes - used) };
};

/** Turns a name written in a statement into the picture kept with the project. */
export const resolver = (p: Pick<Project, "files">): Resolve => (name) => {
  const found = p.files.find((f) => f.name === name.trim());
  return found ? { src: found.url, w: found.w, h: found.h } : null;
};

/** Every picture the statement places, in the order the reader meets them. */
const docBlocks = (p: Project): Block[] => {
  const resolve = resolver(p);
  return DOC_FIELDS.flatMap((f) => parseMarkdown(p.doc[f], resolve));
};

/** The names of the pictures kept with the project that the statement places. */
export const placedFiles = (p: Project): Set<string> =>
  new Set(docBlocks(p).flatMap((b) => (b.k === "img" && b.src ? [b.name] : [])));

/* ------------------------------------------------------------------ tests */

/** Why nothing of a project can be changed by whoever has it open, or nothing if it can. */
export function readOnlyWhy(p: Project & Partial<Pick<Stored, "role" | "owner">>): string {
  if (p.role !== "viewer") return "";
  // one that goes by a problem's code came with the site, and has no project to change
  if (/^AOJ-/.test(p.id)) return "read only: this problem came with the site, so it is not edited here";
  const others = p.meta.coauthors.some((h) => h !== p.owner) ? " and the co-authors" : "";
  return `read only: only ${p.owner}, the author,${others} can change it`;
}

/** Why the tests cannot be run now, or nothing if they can. */
export const cannotRun = (p: Project, running: boolean) =>
  readOnlyWhy(p) ? readOnlyWhy(p) : running ? "wait for the run under way to finish" : p.tests.length === 0 && "add a test first";

/** Has the project a validator? One nobody has written is no validator, as `Validator::written` in labs has it. */
export const validates = ({ validator: v }: Pick<Project, "validator">) => v.reads === "stdin" && !isStarter("validator", v.code);

/** What the last build made of each test, by id. */
export type Builds = Record<string, TestBuild>;

/** A test's file: typed out, or what its script printed at the last build. */
export const testInput = (t: Test, builds: Builds) =>
  t.origin === "script" ? (builds[t.id]?.input ?? "") : t.input;

/** A test's answer: typed out, or what the reference solution printed at the last build. */
export const testAnswer = (t: Test, builds: Builds) =>
  t.answer === "custom" ? t.expected : (builds[t.id]?.answer ?? "");

/**
 * Is a file of this test too long for the statement to print? Samples are shown
 * whole, so one that would be cut short is not one.
 */
export const tooLongForSample = (t: Test, b: TestBuild | undefined) => {
  if (b?.stale) b = undefined;
  return (t.origin === "script" ? (b?.inputBytes ?? 0) > JUDGE.sampleBytes : longerThan(t.input, JUDGE.sampleBytes)) ||
  (t.answer === "custom" ? longerThan(t.expected, JUDGE.sampleBytes) : (b?.answerBytes ?? 0) > JUDGE.sampleBytes);
};

/**
 * Where a test stands: `waiting` to be run, for the first time or again since
 * something that decides it changed, or run and `passed` or `failed`.
 */
export const testState = (b: TestBuild | undefined): "waiting" | "passed" | "failed" =>
  !b || b.stale
    ? "waiting"
    : b.valid === true && b.answer !== null && b.verdict === "AC"
      ? "passed"
      : "failed";

/** Why a failed test failed, where the build did not say it in words of its own. */
export const whyFailed = (t: Test, b: TestBuild): string =>
  b.verdict === "WA"
    ? t.answer === "solution"
      ? "The checker returned false on the reference solution’s own output."
      : "The checker returned false on the reference solution’s output. Correct the expected output, the solution or the checker."
    : b.fault || b.message
      ? ""
      : b.verdict
        ? `The reference solution got ${verdictLabel(b.verdict as VerdictCode).toLowerCase()}.`
        : "The test has no result.";

/**
 * Did the solution print another answer than the one typed, line breaks and
 * spaces aside? Of files too long to be here whole, only the starts can tell.
 */
export function printedOther(b: TestBuild): boolean {
  const [mine, typed] = [b.output ?? "", b.answer ?? ""].map((s) => s.trim().split(/\s+/));
  const cut = b.outputBytes > byteLength(b.output ?? "") || b.answerBytes > byteLength(b.answer ?? "");
  // the last word of a start may be half of one
  const upTo = Math.min(mine.length, typed.length) - (cut ? 1 : 0);
  return (!cut && mine.length !== typed.length) || mine.slice(0, upTo).some((w, i) => w !== typed[i]);
}

/** Is it the reference solution that stopped a whole build, by not compiling? */
export const solutionStopped = (said: string) => said.startsWith("the reference solution");

/** Did the setter's validator turn this test down, or break on it? */
export const refused = (b: TestBuild | undefined) => !!b?.fault?.startsWith("the validator");

/**
 * What went wrong with a test, by where it shows: in place of what the script
 * would have printed, in place of what the solution would have, or, where it is
 * neither's crash, under them, the validator's word in a box of its own. `stopped` is why the build ended before it had a
 * result. A crash is told until the next run, a verdict only while it stands.
 */
export function failureOf(t: Test, b: TestBuild | undefined, stopped: string): { script?: string; validator?: string; solution?: string; rest?: string } {
  if (stopped) return { [solutionStopped(stopped) ? "solution" : "rest"]: stopped.trim() };
  if (!b) return {};
  const said = (b.fault || b.message || "").trim();
  if (refused(b)) return testState(b) === "failed" ? { validator: said } : {};
  if (b.fault && t.origin === "script" && /\bscript\b/.test(b.fault)) return { script: said };
  if (!b.fault && b.verdict !== "AC" && b.verdict !== "WA" && (said || b.verdict) && !said.startsWith("the checker"))
    return { solution: said || whyFailed(t, b) };
  return testState(b) === "failed" ? { rest: said } : {};
}

/**
 * What went wrong in a build that has just ended, in a line, or nothing if
 * nothing did. `only` names the tests it was for, where it was not for all.
 */
export function buildTrouble(tests: Test[], build: Build | null, error: string, only: string[] | null): string {
  const stopped = error || (build?.state === "failed" ? firstLine(build.message) || "the build failed" : "");
  if (stopped) return sentence(stopped);
  const builds = Object.fromEntries((build?.tests ?? []).map((b) => [b.id, b]));
  const names = testNames(tests);
  const failed = tests.flatMap((t) =>
    (!only || only.includes(t.id)) && testState(builds[t.id]) === "failed"
      ? [{ name: names.get(t.id)!, why: sentence(firstLine(builds[t.id].fault || builds[t.id].message) || whyFailed(t, builds[t.id])) }]
      : [],
  );
  if (!failed.length) return "";
  if (failed.length === 1) return `${failed[0].name}: ${failed[0].why}`;
  const same = failed.every((f) => f.why === failed[0].why);
  return `${failed.length} tests failed. ${same ? "" : `${failed[0].name}: `}${failed[0].why}`;
}

const sentence = (s: string) => {
  const t = s.trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** The tests the statement prints as worked examples. */
const filledSamples = (p: Project, builds: Builds) =>
  p.tests.filter(
    (t) => t.sample && !tooLongForSample(t, builds[t.id]) && (testInput(t, builds).trim() !== "" || testAnswer(t, builds).trim() !== ""),
  );

/** The comparison the browser can run, given what the checker tab declares. */
export function toChecker(p: Project): Checker {
  if (p.checker.mode === "custom") return { kind: "special" };
  const b = builtinById(p.checker.builtin);
  if (b.compare === "float") return { kind: "float", eps: p.checker.eps.trim() };
  return { kind: "tokens" };
}

/* ---------------------------------------------------------------- preview */

/** The code a preview carries before the archive has given it a real one. */
export const PREVIEW_CODE = "AOJ-NEW";

/** The project as the archive would store it, so the preview runs through `ProblemStatement`. */
export function toProblem(p: Project, code: string, author: string, builds: Builds): FullProblem {
  const resolve = resolver(p);
  const samples: Sample[] = filledSamples(p, builds).map((t, i) => ({
    id: String(i + 1),
    input: testInput(t, builds).replace(/\s+$/, ""),
    output: testAnswer(t, builds).replace(/\s+$/, ""),
    note: t.note.trim() || undefined,
  }));

  return {
    code,
    edition: 0,
    title: p.meta.title.trim() || p.name,
    /* rated and tagged once it is on the problemset, not by its setter */
    difficulty: "unrated",
    tags: [],
    author,
    coauthors: p.meta.coauthors.filter((h) => h !== author),
    org: null,
    added: p.updated,
    solved: 0,
    acceptance: 0,
    origin: spans(p.meta.origin.trim() || ORIGINAL),
    limits: { timeMs: p.meta.timeMs, memoryMb: p.meta.memoryMb },
    checker: toChecker(p),
    statement: parseMarkdown(p.doc.statement, resolve),
    input: parseMarkdown(p.doc.input, resolve),
    output: parseMarkdown(p.doc.output, resolve),
    samples,
    notes: p.doc.notes.trim()
      ? parseMarkdown(p.doc.notes, resolve)
      : undefined,
  };
}

