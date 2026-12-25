/** The programs a problem needs — checker, validator, generator, solution — as functions framed per language. */
import type { Field } from "./model";
import { baseName, nameList, repeatAt } from "./quantities";
import { FRAMES, TOOLKITS, type Frame, type Recipe } from "./vocab";

/** Which of the three programs a code field is editing. */
export type ProgramKind = "checker" | "validator" | "generator" | "solution";

/**
 * A checker reads the submission's output from its standard input. Beside it,
 * it is handed the test's input and the expected output (`answer`), or the
 * input alone (`output`). Empty, it was written when all three came as lines.
 */
export type Reads = "output" | "answer" | "";

const EMPTY_FRAME: Frame = { head: "", body: "", tail: "" };

/** The shipped frame, before the declared format has had its say. */
const frameOf = (kind: ProgramKind, lang: string): Frame =>
  FRAMES[kind]?.[lang] ?? EMPTY_FRAME;

const joinFrame = (f: Frame) => [f.head, f.body, f.tail].filter((s) => s !== "").join("\n");

/** The whole function as it starts out: signature, a worked body, and the brace that closes it. */
export const starterOf = (kind: ProgramKind, lang: string, frame?: Frame) =>
  joinFrame(frame ?? frameOf(kind, lang));

const CHECKER_FRAMES: Record<Reads, string> = { answer: "checker", output: "checkerOutput", "": "checkerLines" };

/** The checker's frame, by what it reads. */
export const checkerFrame = (reads: Reads, lang: string): Frame =>
  FRAMES[CHECKER_FRAMES[reads]]?.[lang] ?? EMPTY_FRAME;

/** A written checker under the signature of what it is now handed; the rest is the setter's. */
export const rereads = (code: string, lang: string, to: Reads) => {
  const { head } = checkerFrame(to, lang);
  const was = (Object.keys(CHECKER_FRAMES) as Reads[])
    .map((reads) => checkerFrame(reads, lang).head)
    .find((h) => h !== head && code.includes(h));
  return was ? code.replace(was, () => head) : code;
};

/** Has this program been written yet, or is it still one of the starters? */
export function isStarter(kind: ProgramKind, code: string): boolean {
  const written = code.trim();
  if (written === "") return true;
  /*
   * Every starter this kind has ever had counts, which is what the keys beside
   * the kind's own hold: the validator once the format names its quantities,
   * and the shapes a starter had before it was changed. A starter is matched on
   * the part below the signature, since the validator's follows the format.
   */
  const shapes = Object.entries(FRAMES)
    .filter(([key]) => key.startsWith(kind))
    .flatMap(([, byLang]) => Object.values(byLang));
  return shapes.some((f) => {
    const below = `${f.body}\n${f.tail}`.trim();
    return below !== "" && written.endsWith(below);
  });
}

/** Code stored as a bare body, from before the signature was the setter's to edit. */
export function reframe(kind: ProgramKind, lang: string, code: string): string {
  if (code.trim() === "") return starterOf(kind, lang);
  const lines = code.replace(/\r\n/g, "\n").split("\n");
  // a body is indented throughout; anything starting in the first column is
  // already a function, or a whole file someone pasted, and is left alone
  if (lines.some((l) => l.trim() !== "" && !/^\s/.test(l))) return code;
  const f = frameOf(kind, lang);
  return [f.head, code, f.tail].filter((s) => s !== "").join("\n");
}

export const toolkitOf = (kind: ProgramKind, lang: string): Recipe[] =>
  TOOLKITS[kind]?.[lang] ?? [];

/* ------------------------------------------------------------ signatures */

/** How a language writes a validator's parameters. */
type Types = { int: string; ints: string; grid: string; text: string };

const TYPES: Record<string, Types> = {
  cpp20: {
    int: "long long ",
    ints: "vector<long long> ",
    grid: "vector<vector<long long>> ",
    text: "string ",
  },
  java17: { int: "long ", ints: "long[] ", grid: "long[][] ", text: "String " },
  rust: { int: "i64", ints: "&[i64]", grid: "&[Vec<i64>]", text: "&str" },
  python3: { int: "", ints: "", grid: "", text: "" },
};

/** A name a program can carry: what was declared, with anything else dropped. */
const varName = (raw: string, fallback: string) => {
  const base = baseName(raw).replace(/[^A-Za-z0-9_]/g, "");
  return /^[A-Za-z_]/.test(base) ? base : fallback;
};

/** One parameter: what it is called, and which of the four shapes it has. */
type Param = { name: string; of: keyof Types };

/** What one format line hands a validator: `n` and `a`, not a file to parse again. */
function fieldParams(f: Field): Param[] {
  switch (f.kind) {
    case "ints":
      return nameList(f.names).map((n) => ({
        name: varName(n, "x"),
        of: "int" as const,
      }));
    case "array":
      return [{ name: varName(f.of, "a"), of: "ints" }];
    case "sized":
      return [
        ...(baseName(f.count) ? [{ name: varName(f.count, "k"), of: "int" as const }] : []),
        { name: varName(f.of, "a"), of: "ints" },
      ];
    case "matrix":
      return [{ name: varName(f.of, "a"), of: "grid" }];
    case "string":
      return [{ name: varName(f.of, "s") || "s", of: "text" }];
    default:
      return [];
  }
}

/**
 * A validator's parameters, and whether it runs once per file or once per test
 * case. A file that repeats a block is handed one case at a time.
 */
function validatorParams(format: Field[]): {
  params: Param[];
  perCase: boolean;
} {
  const start = repeatAt(format);
  const lines = start === -1 ? format : format.slice(start + 1);
  const params = lines.flatMap(fieldParams);
  // names repeat across the block of a multi-case file; the first one wins
  const seen = new Set<string>();
  return {
    params: params.filter((p) => (seen.has(p.name) ? false : (seen.add(p.name), true))),
    perCase: start !== -1,
  };
}

/** `long long n, vector<long long> a` — the parameter list, as it is written. */
const paramList = (params: Param[], lang: string) => {
  const t = TYPES[lang] ?? TYPES.cpp20;
  if (lang === "rust") return params.map((p) => `${p.name}: ${t[p.of]}`).join(", ");
  if (lang === "python3") return params.map((p) => p.name).join(", ");
  return params.map((p) => `${t[p.of]}${p.name}`).join(", ");
};

/** The validator, framed by the format. With nothing declared, the whole file as lines. */
export function validatorFrame(lang: string, format: Field[]): Frame {
  const shipped = frameOf("validator", lang);
  const { params, perCase } = validatorParams(format);
  if (params.length === 0) return shipped;

  const name = perCase ? "validCase" : "valid";
  const args = paramList(params, lang);

  const head =
    lang === "python3"
      ? `def ${name}(${args}):`
      : lang === "rust"
        ? `fn ${name}(${args}) -> bool {`
        : lang === "java17"
          ? `boolean ${name}(${args}) {`
          : `bool ${name}(${args}) {`;

  return { ...(FRAMES.validatorTyped?.[lang] ?? shipped), head };
}

/** What the validator's contract says it is handed, in the setter's own names. */
export const validatorGets = (format: Field[]) => {
  const { params, perCase } = validatorParams(format);
  if (params.length === 0) return "the whole test file as lines — no format is declared";
  const names = params.map((p) => p.name).join(", ");
  return perCase ? `${names} — one test case at a time` : names;
};
