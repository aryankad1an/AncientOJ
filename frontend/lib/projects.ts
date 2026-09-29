/**
 * Projects in the lab, and the rules for when one is finished. Written on every
 * keystroke, so there is no save button; `write` is the one place persistence
 * happens.
 */
"use client";

import { useSyncExternalStore } from "react";
import { readStored, writeStored } from "./drafts";
import { spans } from "./markdown";
import { isProseMode, parseProse, type ProseMode } from "./prose";
import { FILES, type ProjectFile } from "./files";
import {
  LEVELS,
  languageById,
  parseTags,
  type Block,
  type Checker,
  type Difficulty,
  type FullProblem,
  type Resolve,
  type Sample,
} from "./content";
import {
  BUILTINS,
  LABS,
  TABS,
  bound,
  builtinById,
  constraintLines,
  field,
  isStarter,
  reframe,
  newId,
  repeatAt,
  starterOf,
  test,
  validate,
  verifyBounds,
  verifyFacts,
  verifyFormat,
  verifySums,
  type Bound,
  type Fact,
  type Field,
  type Origin,
  type SumRule,
  type Test,
} from "./labs";

const KEY = "aoj:labs:v1";

export type ProjectKind = "problem";

/** The four pieces of prose a problem is written in. */
export const DOC_FIELDS = ["statement", "input", "output", "notes"] as const;
export type DocField = (typeof DOC_FIELDS)[number];

const modesFrom = (mode: ProseMode, held?: Partial<Record<DocField, ProseMode>>) =>
  Object.fromEntries(
    DOC_FIELDS.map((f) => [f, isProseMode(held?.[f] ?? "") ? held![f]! : mode]),
  ) as Record<DocField, ProseMode>;

/** A sample as it was stored before samples became tests; read on the way in. */
type SampleCase = { id: string; input: string; output: string; note: string };

export type Project = {
  id: string;
  name: string;
  kind: ProjectKind;
  created: string;
  updated: string;
  /** everything the problemset row and the head of the page carry */
  meta: {
    title: string;
    difficulty: Difficulty;
    tags: string;
    org: string;
    origin: string;
    /** handles in `data/people.json`, credited beside you */
    coauthors: string[];
    timeMs: number;
    memoryMb: number;
  };
  /**
   * The statement, previewed as it is typed. Each piece is written in the
   * language that suits it: a statement in Markdown beside an input format
   * pasted out of a LaTeX source is ordinary, so the mode is per piece.
   */
  doc: {
    modes: Record<DocField, ProseMode>;
    statement: string;
    input: string;
    output: string;
    notes: string;
  };
  /** pictures the statement places, kept with the project and named by it */
  files: ProjectFile[];
  bounds: Bound[];
  sums: SumRule[];
  /** what a range cannot say: a permutation, a palindrome, a connected tree */
  facts: Fact[];
  /** optional — an empty format declares nothing and validates everything */
  format: Field[];
  /** the program that enforces the facts, run on the judge rather than here */
  validator: { on: boolean; lang: string; code: string };
  /** the reference solution: what a correct answer is, in code */
  solution: { lang: string; code: string };
  tests: Test[];
  checker: {
    mode: "builtin" | "custom";
    /** which of the shipped checkers, when the mode is `builtin` */
    builtin: string;
    /** the tolerance a float comparison uses */
    eps: string;
    /** what makes an answer valid, when a program has to decide */
    note: string;
    lang: string;
    code: string;
  };
};

const today = () => new Date().toISOString().slice(0, 10);

/** A new project: enough shape to start typing into, nothing pretended. */
export function blankProject(name: string, kind: ProjectKind = "problem"): Project {
  return {
    id: newId(),
    name: name.trim() || "Untitled project",
    kind,
    created: today(),
    updated: today(),
    meta: {
      title: "",
      difficulty: "medium",
      tags: "",
      org: "",
      origin: "",
      coauthors: [],
      timeMs: LABS.timeMs,
      memoryMb: LABS.memoryMb,
    },
    doc: { modes: modesFrom("markdown"), statement: "", input: "", output: "", notes: "" },
    files: [],
    bounds: [bound({ name: "n", lo: "1", hi: "", note: "" })],
    sums: [],
    facts: [],
    format: [field({ kind: "ints", names: "n" })],
    validator: { on: false, lang: "cpp20", code: starterOf("validator", "cpp20") },
    solution: { lang: "cpp20", code: starterOf("solution", "cpp20") },
    tests: [test({ sample: true })],
    checker: {
      mode: "builtin",
      builtin: "wcmp",
      eps: "1e-6",
      note: "",
      lang: "cpp20",
      code: starterOf("checker", "cpp20"),
    },
  };
}

/* ------------------------------------------------------------------ store */

type Store = { items: Project[] };

let state: Store | null = null;
const listeners = new Set<() => void>();
const EMPTY: Store = { items: [] };

/* The solution has changed shape twice — the language's whole-file template,
   then a bare function. One still sitting on either is not a written solution,
   so it starts again from what the section ships today. */
const startSolution = (lang: string, code: string) =>
  isStarter("solution", code) || code.trim() === (languageById(lang).template ?? "").trim()
    ? starterOf("solution", lang)
    : code;

/** Fills in fields added since a project was stored, so nothing downstream has to ask. */
function hydrate(p: Project): Project {
  /* one mode used to cover the whole statement; it becomes each piece's own */
  const was = p.doc as (Project["doc"] & { mode?: string }) | undefined;
  const mode = isProseMode(was?.mode ?? "") ? (was!.mode as ProseMode) : "markdown";
  /* the old list is dropped rather than spread onward, or every read would
     fold the same samples in again under the ids they already have */
  const { samples: stored, ...rest } = p as Project & { samples?: SampleCase[] };
  return {
    ...rest,
    doc: { ...p.doc, modes: modesFrom(mode, p.doc?.modes) },
    meta: { ...p.meta, coauthors: p.meta?.coauthors ?? [] },
    files: p.files ?? [],
    facts: p.facts ?? [],
    validator: p.validator
      ? { ...p.validator, code: reframe("validator", p.validator.lang, p.validator.code) }
      : { on: false, lang: "cpp20", code: starterOf("validator", "cpp20") },
    checker: {
      ...p.checker,
      code: reframe("checker", p.checker?.lang ?? "cpp20", p.checker?.code ?? ""),
    },
    solution: p.solution
      ? { ...p.solution, code: startSolution(p.solution.lang, p.solution.code) }
      : { lang: "cpp20", code: starterOf("solution", "cpp20") },
    /*
     * Samples used to be their own list; they are tests that happen to be
     * printed, so a stored one is folded in as a test marked `sample` and the
     * old list is dropped. Origin lost its `sample` member in the same move.
     */
    tests: [
      ...(stored ?? [])
        .filter((s) => s.input.trim() || s.output.trim())
        .map((s) =>
          test({
            id: s.id,
            sample: true,
            input: s.input,
            answer: "custom",
            expected: s.output,
            note: s.note,
          }),
        ),
      ...(p.tests ?? []).map((t) => ({
        ...t,
        origin: (t.origin === "script" ? "script" : "manual") as Origin,
        sample: t.sample ?? false,
        answer: t.answer ?? "custom",
        lang: t.lang ?? "cpp20",
        code: reframe("generator", t.lang ?? "cpp20", t.code ?? ""),
        generated: t.generated ?? "",
      })),
    ],
  };
}

function load(): Store {
  if (state) return state;
  const raw = readStored(KEY);
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<Store>) : null;
    state = { items: (parsed?.items ?? []).map(hydrate) };
  } catch {
    // a half-written or hand-edited value is not worth an error; start clean
    state = { items: [] };
  }
  return state;
}

/** False when the browser refused to keep it — only a picture is big enough to. */
function write(next: Store): boolean {
  const before = state;
  state = next;
  const kept = writeStored(KEY, JSON.stringify(next));
  if (!kept && before) state = before;
  listeners.forEach((l) => l());
  return kept;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Every project, newest change first. Server rendering gets an empty shelf. */
export function useProjects(): Project[] {
  const store = useSyncExternalStore(subscribe, load, () => EMPTY);
  return store.items;
}

export function createProject(name: string, kind: ProjectKind = "problem"): Project {
  const project = blankProject(name, kind);
  write({ items: [project, ...load().items] });
  return project;
}

/** Autosave: every edit is a patch, and every patch is written immediately. */
export function patchProject(id: string, patch: Partial<Omit<Project, "id" | "created">>) {
  write({
    items: load().items.map((p) =>
      p.id === id ? { ...p, ...patch, updated: today() } : p,
    ),
  });
}

export function removeProject(id: string) {
  write({ items: load().items.filter((p) => p.id !== id) });
}

/** Restores a project that was removed, in the place it was removed from. */
export function restoreProject(project: Project, at: number) {
  const items = [...load().items];
  items.splice(Math.min(at, items.length), 0, project);
  write({ items });
}

export function duplicateProject(id: string): Project | null {
  const source = load().items.find((p) => p.id === id);
  if (!source) return null;
  const copy: Project = {
    ...structuredClone(source),
    id: newId(),
    name: `${source.name} copy`,
    created: today(),
    updated: today(),
  };
  write({ items: [copy, ...load().items] });
  return copy;
}

export const findProject = (items: Project[], id: string) =>
  items.find((p) => p.id === id) ?? null;

/** The stored project, for the handlers that run outside a render. */
export const getProject = (id: string) => findProject(load().items, id);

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

/** Keeps a picture, or says why it could not — the browser refuses by running out of room. */
export function attachFile(id: string, file: ProjectFile, at?: number): string | null {
  const project = getProject(id);
  if (!project) return "that project is no longer on the shelf";
  const files = [...project.files];
  files.splice(at ?? files.length, 0, file);
  const kept = write({
    items: load().items.map((x) => (x.id === id ? { ...x, files, updated: today() } : x)),
  });
  return kept ? null : `there is no room left in this browser for ${file.name}`;
}

export function detachFile(id: string, fileId: string) {
  patchProject(id, {
    files: (getProject(id)?.files ?? []).filter((f) => f.id !== fileId),
  });
}

/** Every picture the statement places, in the order the reader meets them. */
export const docBlocks = (p: Project): Block[] => {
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
export const testInput = (t: Test) => (t.origin === "script" ? t.generated : t.input);

/** The tests the statement prints as worked examples. */
export const filledSamples = (p: Project) =>
  p.tests.filter((t) => t.sample && (testInput(t).trim() !== "" || t.expected.trim() !== ""));

/** Tests the validator rejects, with the reason, in the order they are listed. */
export function invalidTests(p: Project) {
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
export function review(p: Project): Section[] {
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

/** The project as the archive would store it, so the preview runs through `ProblemStatement`. */
/** The code a preview carries before the archive has given it a real one. */
export const PREVIEW_CODE = "AOJ-NEW";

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

/** True when the format reads several test cases out of one file. */
export const isMultiTest = (p: Project) => repeatAt(p.format) !== -1;
