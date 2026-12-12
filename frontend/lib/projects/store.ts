// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
/**
 * Projects in the lab, kept in this browser. Written on every keystroke, so
 * there is no save button; `write` is the one place persistence happens.
 */
"use client";

import { useSyncExternalStore } from "react";
import { readStored, writeStored } from "../drafts";
import { isProseMode, type ProseMode } from "../prose";
import type { ProjectFile } from "../files";
import { languageById, today } from "../content";
import { isStarter, newId, reframe, starterOf, test, type Origin } from "../labs";
import { blankProject, modesFrom, type Project, type ProjectKind, type SampleCase } from "./model";

const KEY = "aoj:labs:v1";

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
const getProject = (id: string) => findProject(load().items, id);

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

