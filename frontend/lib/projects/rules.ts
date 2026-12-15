/**
 * What can be said about a project in the browser: which pictures it uses and
 * misses, each test's file and answer as the last build left them, and the
 * problem it would publish as. Whether it is ready is the labs service's word.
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
import { builtinById, constraintLines, type Test } from "../labs";
import { DOC_FIELDS, type Project } from "./model";
import type { TestBuild } from "./api";

/* ------------------------------------------------------------------ files */

/** What a project's pictures take up, against what it may take up. */
export const fileRoom = (p: Project) => {
  const used = p.files.reduce((n, f) => n + f.bytes, 0);
  return { used, of: FILES.totalBytes, left: Math.max(0, FILES.totalBytes - used) };
};

/** Turns a name written in a statement into the picture kept with the project. */
export const resolver = (p: Project): Resolve => (name) => {
  const found = p.files.find((f) => f.name === name.trim());
  return found ? { src: found.url, w: found.w, h: found.h } : null;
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

/* ------------------------------------------------------------------ tests */

/** What the last build made of each test, by id. */
export type Builds = Record<string, TestBuild>;

/** A test's file: typed out, or what its script printed at the last build. */
export const testInput = (t: Test, builds: Builds) =>
  t.origin === "script" ? (builds[t.id]?.input ?? "") : t.input;

/** A test's answer: typed out, or what the reference solution printed at the last build. */
export const testAnswer = (t: Test, builds: Builds) =>
  t.answer === "custom" ? t.expected : (builds[t.id]?.answer ?? "");

/** The tests the statement prints as worked examples. */
const filledSamples = (p: Project, builds: Builds) =>
  p.tests.filter(
    (t) => t.sample && (testInput(t, builds).trim() !== "" || testAnswer(t, builds).trim() !== ""),
  );

/** The comparison the browser can run, given what the checker tab declares. */
export function toChecker(p: Project): Checker {
  if (p.checker.mode === "custom")
    return { kind: "special", note: p.checker.note.trim() || "a custom checker decides this" };
  const b = builtinById(p.checker.builtin);
  if (b.compare === "float") return { kind: "float", eps: b.eps ?? p.checker.eps };
  return b.compare === "exact" ? { kind: "exact" } : { kind: "tokens" };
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

