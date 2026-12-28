/** The words Labs is built from, as `data/labs.json` gives them, and their labels. */
import labsJson from "@/data/labs.json";
import type { Checker } from "../content";

/* ------------------------------------------------------------- vocabulary */

type Named = { id: string; label: string; hint?: string };

type Builtin = Named & { compare: CheckerKind; eps?: string };

/** One row of a reference table: the thing you want, and how it is written. */
export type Recipe = {
  what: string;
  how: string;
  /** the heading it sits under */ group?: string;
};

/** Recipes in the order given, gathered under the heading each names. */
export const byGroup = (rows: Recipe[]): { group: string; rows: Recipe[] }[] => {
  const out: { group: string; rows: Recipe[] }[] = [];
  rows.forEach((r) => {
    const group = r.group ?? "";
    const last = out[out.length - 1];
    if (last && last.group === group) last.rows.push(r);
    else out.push({ group, rows: [r] });
  });
  return out;
};

type LabsFile = {
  defaults: { timeMs: number; memoryMb: number; maxTests: number; maxTemplates: number };
  types: Named[];
  tabs: Named[];
  checkers: Named[];
  builtins: Builtin[];
  fields: Named[];
  alphabets: (Named & { chars: string })[];
  origins: Named[];
  /** what can be written in a statement, per language it is written in */
  syntax: Record<string, Recipe[]>;
  /** the picture the guide's figure examples place */
  sample: { name: string; src: string; w: number; h: number };
  /** how to finish the checker, the validator and a test script */
  guides: Record<string, Recipe[]>;
  /** the file around each function, per kind of program and per language */
  frames: Record<string, Record<string, Frame>>;
  /** the calls a kind of program is handed, per language */
  toolkits: Record<string, Record<string, Recipe[]>>;
};

/** A program as a function: the lines above, the body that is stored, the lines that close it. */
export type Frame = { head: string; body: string; tail: string };

const file = labsJson as LabsFile;

export const LABS = file.defaults;
/** How long each part of a project may be, as the labs service holds it. */
export const LAB_LIMITS = labsJson.limits;
export const PROJECT_TYPES = file.types;
export const TABS = file.tabs;
const CHECKERS = file.checkers;
export const BUILTINS = file.builtins;
export const FIELDS = file.fields;
export const ALPHABETS = file.alphabets;
const ORIGINS = file.origins;
export const SYNTAX = file.syntax;

/** Resolves the guide's own example picture, so a figure example draws one. */
export const sampleResolve = (name: string) =>
  name.trim() === file.sample.name
    ? { src: file.sample.src, w: file.sample.w, h: file.sample.h }
    : null;
export const GUIDES = file.guides;
export const FRAMES = file.frames;
export const TOOLKITS = file.toolkits;

type CheckerKind = Checker["kind"];

const labelOf = (list: Named[], id: string) => list.find((x) => x.id === id)?.label ?? id;
const hintOf = (list: Named[], id: string) => list.find((x) => x.id === id)?.hint ?? "";

const descOf = (list: Named[], id: string) =>
  (list.find((x) => x.id === id) as { desc?: string } | undefined)?.desc ?? "";

export const fieldLabel = (kind: string) => labelOf(FIELDS, kind);
export const fieldHint = (kind: string) => hintOf(FIELDS, kind);
export const fieldDesc = (kind: string) => descOf(FIELDS, kind);

export const originLabel = (origin: string) => labelOf(ORIGINS, origin);
export const builtinById = (id: string) => BUILTINS.find((b) => b.id === id) ?? BUILTINS[0];

/** A reals checker's tolerance: a number above 0 and below 1, as `1e-6` or `0.000001`. */
export const toleranceOk = (eps: string) => {
  const x = Number(eps.trim());
  return eps.trim() !== "" && Number.isFinite(x) && x > 0 && x < 1;
};

/** How the problem page says a submitted answer will be compared. */
export const checkerLabel = (c: Checker) =>
  c.kind === "float" ? `${labelOf(CHECKERS, c.kind)} (${c.eps})` : labelOf(CHECKERS, c.kind);

export const alphabetChars = (id: string) =>
  ALPHABETS.find((a) => a.id === id)?.chars ?? ALPHABETS[0].chars;
