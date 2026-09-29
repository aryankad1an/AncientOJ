/**
 * Which language a statement is written in, and the one call that reads it.
 * Both end as the same blocks, so everything downstream is written once.
 */
import type { Block, Resolve } from "./content";
import { parseMarkdown } from "./markdown";
import { parseLatex } from "./latex";

export type ProseMode = "markdown" | "latex";

export const isProseMode = (v: string): v is ProseMode => v === "markdown" || v === "latex";

export const parseProse = (src: string, mode: ProseMode, resolve?: Resolve): Block[] =>
  mode === "latex" ? parseLatex(src, resolve) : parseMarkdown(src, resolve);

/** How a figure is written, in the language being written in. */
export const figureRef = (name: string, mode: ProseMode) =>
  mode === "latex" ? `\\includegraphics{${name}}` : `![](${name})`;
