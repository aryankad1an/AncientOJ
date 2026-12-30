/** The programs a problem needs — checker, validator, generator, solution — as functions framed per language. */
import { FRAMES, TOOLKITS, type Frame, type Recipe } from "./vocab";

/** Which of the three programs a code field is editing. */
export type ProgramKind = "checker" | "validator" | "generator" | "solution";

/**
 * A checker reads the submission's output from its standard input, and is
 * handed the test's input and the expected output as streams (`answer`).
 * Empty, it was written when all three came as lines.
 */
export type Reads = "answer" | "";

const EMPTY_FRAME: Frame = { head: "", body: "", tail: "" };

/** The shipped frame. */
const frameOf = (kind: ProgramKind, lang: string): Frame =>
  FRAMES[kind]?.[lang] ?? EMPTY_FRAME;

const joinFrame = (f: Frame) => [f.head, f.body, f.tail].filter((s) => s !== "").join("\n");

/** The whole function as it starts out: its signature, what it can call in comments, and the brace that closes it. */
export const starterOf = (kind: ProgramKind, lang: string, frame?: Frame) =>
  joinFrame(frame ?? frameOf(kind, lang));

/** The checker's frame, by what it reads. */
export const checkerFrame = (reads: Reads, lang: string): Frame =>
  FRAMES[reads ? "checker" : "checkerLines"]?.[lang] ?? EMPTY_FRAME;

/** Is this program still one of the starters, of today or from before? */
export function isStarter(kind: ProgramKind, code: string): boolean {
  const written = code.trim();
  if (written === "") return true;
  const shapes = Object.entries(FRAMES)
    .filter(([key]) => key.startsWith(kind))
    .flatMap(([, byLang]) => Object.values(byLang));
  return shapes.some((f) => written === joinFrame(f).trim());
}

export const toolkitOf = (kind: ProgramKind, lang: string): Recipe[] =>
  TOOLKITS[kind]?.[lang] ?? [];
