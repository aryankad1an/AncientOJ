// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
/**
 * What can be said about a project without touching storage: which pictures
 * it uses and misses, whether each tab has what it needs, and the problem it
 * would publish as.
 */
import { FILES } from "../files";
import { spans } from "../markdown";
import { parseProse } from "../prose";
import {
  LEVELS,
  parseTags,
  type Block,
  type Checker,
  type FullProblem,
  type Resolve,
  type Sample,
} from "../content";
import {
  BUILTINS,
  TABS,
  builtinById,
  constraintLines,
  isStarter,
  validate,
  verifyBounds,
  verifyFacts,
  verifyFormat,
  verifySums,
  type Test,
} from "../labs";
import { DOC_FIELDS, type Project } from "./model";

/* ------------------------------------------------------------------ files */

/** What a project's pictures take up, against what it may take up. */
export const fileRoom = (p: Project) => {
  const used = p.files.reduce((n, f) => n + f.bytes, 0);
  return { used, of: FILES.totalBytes, left: Math.max(0, FILES.totalBytes - used) };
};

/** Turns a name written in a statement into the picture kept with the project. */
export const resolver = (p: Project): Resolve => (name) => {
  const found = p.files.find((f) => f.name === name.trim());
  return found ? { src: found.data, w: found.w, h: found.h } : null;
};

/** Every picture the statement places, in the order the reader meets them. */
const docBlocks = (p: Project): Block[] => {
  const resolve = resolver(p);
  return DOC_FIELDS.flatMap((f) => parseProse(p.doc[f], p.doc.modes[f], resolve));
};

/** Names the statement writes that no file answers to. */
export const missingFiles = (p: Project): string[] =>
  docBlocks(p)
    .filter((b): b is Extract<Block, { k: "img" }> => b.k === "img" && b.src === "")
    .map((b) => b.name);

/** True when a picture is placed somewhere in the statement. */
export const fileUsed = (p: Project, name: string) =>
  docBlocks(p).some((b) => b.k === "img" && b.name === name);

/* -------------------------------------------------------------- readiness */

export type Section = { id: string; label: string; done: boolean };

/** A test's file: typed out, or printed by the script that stands for it. */
const testInput = (t: Test) => (t.origin === "script" ? t.generated : t.input);

/** The tests the statement prints as worked examples. */
const filledSamples = (p: Project) =>
  p.tests.filter((t) => t.sample && (testInput(t).trim() !== "" || t.expected.trim() !== ""));

/** Tests the validator rejects, with the reason, in the order they are listed. */
function invalidTests(p: Project) {
  if (verifyFormat(p.format, p.bounds).length > 0) return [];
  return p.tests
    .map((t, i) => ({ n: i + 1, t, result: validate(testInput(t), p.format, p.bounds, p.sums) }))
    /* a script that has not been run has no file to read, which is not a fault */
    .filter((r) => testInput(r.t).trim() !== "" && !r.result.ok);
}

/** The comparison the browser can run, given what the checker tab declares. */
export function toChecker(p: Project): Checker {
  if (p.checker.mode === "custom")
    return { kind: "special", note: p.checker.note.trim() || "a custom checker decides this" };
  const b = builtinById(p.checker.builtin);
  if (b.compare === "float") return { kind: "float", eps: b.eps ?? p.checker.eps };
  return b.compare === "exact" ? { kind: "exact" } : { kind: "tokens" };
}

/** Whether each tab has everything it needs. */
function review(p: Project): Section[] {
  const samples = filledSamples(p);

  const done: Record<string, boolean> = {
    overview:
      p.meta.title.trim() !== "" &&
      parseTags(p.meta.tags).length > 0 &&
      p.meta.timeMs > 0 &&
      p.meta.memoryMb > 0,
    statement:
      p.doc.statement.trim() !== "" &&
      p.doc.input.trim() !== "" &&
      p.doc.output.trim() !== "",
    files: missingFiles(p).length === 0,
    constraints:
      p.bounds.length > 0 &&
      verifyBounds(p.bounds).length === 0 &&
      verifySums(p.sums, p.bounds).length === 0 &&
      verifyFacts(p.facts).length === 0,
    /* the format is optional: declared or not, only a contradiction is a fault */
    format:
      verifyFormat(p.format, p.bounds).length === 0 &&
      !(p.validator.on && isStarter("validator", p.validator.code)),
    solution: !isStarter("solution", p.solution.code),
    tests:
      p.tests.length > 0 &&
      samples.length > 0 &&
      invalidTests(p).length === 0 &&
      p.tests.every((t) =>
        t.origin === "script" ? !isStarter("generator", t.code) : t.input.trim() !== "",
      ),
    checker:
      p.checker.mode === "builtin"
        ? BUILTINS.some((b) => b.id === p.checker.builtin)
        : !isStarter("checker", p.checker.code) && p.checker.note.trim() !== "",
  };

  return TABS.map((t) => ({ id: t.id, label: t.label, done: done[t.id] ?? true }));
}

/** How far along a project is, for the row in the project list. */
export function progress(p: Project) {
  const sections = review(p);
  return { done: sections.filter((s) => s.done).length, of: sections.length };
}

/* ---------------------------------------------------------------- preview */

/** The code a preview carries before the archive has given it a real one. */
export const PREVIEW_CODE = "AOJ-NEW";

/** The project as the archive would store it, so the preview runs through `ProblemStatement`. */
export function toProblem(p: Project, code: string, author: string): FullProblem {
  const resolve = resolver(p);
  const samples: Sample[] = filledSamples(p).map((t, i) => ({
    id: String(i + 1),
    input: testInput(t).replace(/\s+$/, ""),
    output: t.expected.replace(/\s+$/, ""),
    note: t.note.trim() || undefined,
  }));

  return {
    code,
    title: p.meta.title.trim() || p.name,
    difficulty: LEVELS.includes(p.meta.difficulty) ? p.meta.difficulty : "medium",
    tags: parseTags(p.meta.tags),
    author,
    coauthors: p.meta.coauthors.filter((h) => h !== author),
    org: p.meta.org || null,
    added: p.updated,
    solved: 0,
    acceptance: 0,
    origin: spans(p.meta.origin.trim() || "original to this archive"),
    limits: { timeMs: p.meta.timeMs, memoryMb: p.meta.memoryMb },
    checker: toChecker(p),
    statement: parseProse(p.doc.statement, p.doc.modes.statement, resolve),
    input: parseProse(p.doc.input, p.doc.modes.input, resolve),
    /*
     * a custom checker's sentence prints with the output format: it is the rule
     * an answer is judged by, and unguessable from the format alone
     */
    output: [
      ...parseProse(p.doc.output, p.doc.modes.output, resolve),
      ...(p.checker.mode === "custom" && p.checker.note.trim()
        ? parseProse(p.checker.note.trim(), p.doc.modes.output, resolve)
        : []),
    ],
    constraints: constraintLines(p.bounds, p.sums, p.facts),
    samples,
    notes: p.doc.notes.trim()
      ? parseProse(p.doc.notes, p.doc.modes.notes, resolve)
      : undefined,
  };
}

