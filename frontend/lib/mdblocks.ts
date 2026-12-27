/**
 * What a block of Markdown is, what Enter means inside one, and where in its
 * source a click on it as it reads lands. All arithmetic on strings, for the
 * Markdown surface.
 */
import { INLINE, MARK, codeFence, codeText } from "./markdown";
import { breakQuote, continueList } from "./mdedit";
import { nestItems } from "./mdlist";
import type { Edit } from "./surface/text";

const { heading: HEADING, bullet: BULLET, number: NUMBER, quote: QUOTE, fence: FENCE } = MARK;

export type Kind = "h2" | "h3" | "h4" | "code" | "math" | "list" | "olist" | "quote" | "table" | "p";

/** What a block is, from its source, so the line being written can be set like it. */
export function kindOf(block: string): Kind {
  const first = block.split("\n")[0] ?? "";
  if (FENCE.test(first)) return "code";
  if (first.trim().startsWith("$$")) return "math";
  const h = HEADING.exec(first);
  if (h) return (["h2", "h3", "h4"] as const)[h[1].length - 1];
  const lines = block.split("\n").filter((l) => l.trim() !== "");
  if (lines.length && lines.every((l) => NUMBER.test(l))) return "olist";
  if (lines.length && lines.every((l) => BULLET.test(l) || NUMBER.test(l))) return "list";
  if (lines.length && lines.every((l) => QUOTE.test(l))) return "quote";
  if (lines.length > 1 && lines[0].includes("|") && MARK.tableRule.test(lines[1])) return "table";
  return "p";
}

/** Whether a fence or a `$$` block has been closed, i.e. whether Enter may leave it. Blank lines after the close do not count. */
const closed = (block: string, kind: Kind) => {
  const lines = block.trimEnd().split("\n");
  if (lines.length < 2) return kind === "math" && MARK.mathLine.test(block);
  const last = lines[lines.length - 1];
  return kind === "code" ? FENCE.test(last) : last.includes("$$");
};

type Enter =
  /** an ordinary newline, inside the block */
  | { k: "newline" }
  /** a change inside the block — the next list marker */
  | { k: "edit"; edit: Edit }
  /** the block ends here and what followed the caret starts the next one */
  | { k: "split"; before: string; after: string };

/**
 * What Enter means at `caret`. In a heading it ends the block. In a paragraph
 * it is a new line, and on an empty line it ends the paragraph. In a list or a quote it carries the marker on, and
 * on an item left empty it comes out a level, or leaves the list. In code, maths or a table it is a
 * newline, until the block is closed or an empty last line says it is done.
 */
export function enterAt(block: string, caret: number): Enter {
  const kind = kindOf(block);
  const before = block.slice(0, caret);
  const after = block.slice(caret);
  const lineStart = before.lastIndexOf("\n") + 1;
  const line = block.slice(lineStart, block.indexOf("\n", caret) === -1 ? block.length : block.indexOf("\n", caret));

  if (kind === "code" || kind === "math") {
    // between the dollars of an empty `$$$$`, the formula gets a line of its own
    if (before.trim() === "$$" && after.trim() === "$$" && !after.startsWith("\n"))
      return { k: "edit", edit: { from: caret, to: caret, text: "\n\n", select: [caret + 1, caret + 1] } };
    if (closed(block, kind) && after.trim() === "") return { k: "split", before: block.trimEnd(), after: "" };
    // the fences are not shown while writing, so the way out is the one every
    // editor has: Enter on an empty last line leaves the block, closing it
    const rest = after.slice(after.indexOf("\n") === -1 ? after.length : after.indexOf("\n")).trim();
    const fence = kind === "code" ? "```" : "$$";
    const isClose = rest === "" || (kind === "code" ? FENCE.test(rest) : rest.includes("$$"));
    // and only once something is written, so a fresh block is not left as it opens
    const written = block.slice(0, Math.max(lineStart - 1, 0)).split("\n").length >= 2;
    if (lineStart > 0 && written && line.trim() === "" && isClose && rest.split("\n").length <= 1) {
      const kept = block.slice(0, lineStart - 1);
      return { k: "split", before: `${kept}\n${rest || fence}`, after: "" };
    }
    return { k: "newline" };
  }

  if (kind === "table") {
    return line.trim() === ""
      ? { k: "split", before: block.slice(0, Math.max(lineStart - 1, 0)), after: after.replace(/^\n/, "") }
      : { k: "newline" };
  }

  const edit = continueList({ value: block, start: caret, end: caret });
  if (edit) {
    if (edit.text !== "") return { k: "edit", edit };
    // an empty item inside another comes out a level
    const out = nestItems(block, caret, caret, -1);
    if (out && out.text !== block.slice(out.from, out.to)) return { k: "edit", edit: out };
    // an empty item: drop it and leave the list, on a line apart from what is left of it
    return {
      k: "split",
      before: block.slice(0, edit.from).replace(/\n$/, ""),
      after: after.trim() && `\n\n${after.replace(/^\n/, "")}`,
    };
  }

  // a heading is one line: Enter ends it
  if (kind.startsWith("h")) return { k: "split", before: before.replace(/\s+$/, ""), after: after.replace(/^\s+/, "") };

  // In a paragraph Enter is a new line, as in any editor. Enter on a line left
  // empty is a blank line, which is how Markdown ends a paragraph: the block
  // ends there and the next begins, with the gap a paragraph has.
  if (line.trim() !== "") return { k: "newline" };
  const lineEnd = block.indexOf("\n", caret) === -1 ? block.length : block.indexOf("\n", caret);
  return {
    k: "split",
    before: block.slice(0, Math.max(lineStart - 1, 0)).replace(/\s+$/, ""),
    after: block.slice(lineEnd).replace(/^\s+/, ""),
  };
}

/** What Shift+Enter means at `caret`: a new line inside the block, carrying a quote's `>` so the line stays in the quote. */
export function breakAt(block: string, caret: number): Enter {
  const edit = breakQuote({ value: block, start: caret, end: caret });
  return edit ? { k: "edit", edit } : { k: "newline" };
}

/* ---------------------------------------------------------- click to caret */

/**
 * For each character a reader sees in the rendered block, the offset of the
 * source character that produced it. Markers and marks are not seen; a line
 * break inside a paragraph is seen as the space it renders as; a list's items
 * render back to back.
 */
function visibleOffsets(block: string): number[] {
  const kind = kindOf(block);
  const out: number[] = [];
  let at = 0;
  const lines = block.split("\n");

  lines.forEach((line, n) => {
    const start = at;
    at += line.length + 1;

    if (kind === "code" || kind === "math") {
      if (n === 0 || n === lines.length - 1) return; // the fences
      for (let i = 0; i < line.length; i++) out.push(start + i);
      out.push(start + line.length);
      return;
    }

    const marker = (HEADING.exec(line) ?? NUMBER.exec(line) ?? BULLET.exec(line) ?? QUOTE.exec(line))?.[0] ?? "";
    const text = line.slice(marker.length);
    const base = start + marker.length;

    let i = 0;
    for (const m of text.matchAll(INLINE)) {
      const idx = m.index ?? 0;
      for (; i < idx; i++) out.push(base + i);
      const token = m[0];
      if (token.startsWith("[")) {
        const label = token.slice(1, token.indexOf("]"));
        for (let j = 0; j < label.length; j++) out.push(base + idx + 1 + j);
      } else if (token.startsWith("@")) {
        // a mention is printed as typed, every character of it
        for (let j = 0; j < token.length; j++) out.push(base + idx + j);
      } else if (token.startsWith("$")) {
        out.push(base + idx);
      } else if (token.startsWith("`")) {
        // the code inside its run of backticks, less a space each end when one was taken off
        const shown = codeText(token);
        const from = codeFence(token).length + (token.length - 2 * codeFence(token).length - shown.length) / 2;
        for (let j = 0; j < shown.length; j++) out.push(base + idx + from + j);
      } else {
        const mark = token.startsWith("**") || token.startsWith("__") ? 2 : 1;
        for (let j = mark; j < token.length - mark; j++) out.push(base + idx + j);
      }
      i = idx + token.length;
    }
    for (; i < text.length; i++) out.push(base + i);

    if (kind !== "list" && kind !== "olist" && n < lines.length - 1) out.push(start + line.length);
  });

  return out;
}

/** The source offset under the `seen`-th character of the rendered block, or its end. */
export function sourceOffset(block: string, seen: number): number {
  const map = visibleOffsets(block);
  if (seen >= map.length) return block.length;
  return map[Math.max(0, seen)];
}
