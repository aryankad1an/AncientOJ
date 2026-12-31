/** Which lines of a Markdown source belong together, and what each one is. */
import { MARK } from "./markdown";

export type LineKind = "p" | "h2" | "h3" | "h4" | "li" | "ol" | "quote" | "fence" | "code" | "math" | "table";

const { heading: HEAD, bullet: BULLET, number: NUMBER, quote: QUOTE, fence: FENCE, tableRule: TABLE_RULE } = MARK;

/** What a heading's line is on the page, which has its own h1; nothing for a line that is none. */
export const headingOf = (line: string) => (["h2", "h3", "h4"] as const)[(HEAD.exec(line)?.[1].length ?? 0) - 1];

/**
 * What each line of a block is, read the way the page's parser reads it:
 * `#`…`###` then a space is a heading (h2…h4, since the page has its own h1),
 * a fence opens code that runs to the next fence, `$$` opens display maths.
 */
export function lineKinds(src: string): LineKind[] {
  const lines = src.split("\n");
  const table = lines.length > 1 && lines[0].includes("|") && TABLE_RULE.test(lines[1]);
  const out: LineKind[] = [];
  let inCode = false;
  let inMath = false;

  for (const line of lines) {
    const t = line.trim();
    if (inCode) {
      out.push(FENCE.test(line) ? "fence" : "code");
      if (FENCE.test(line)) inCode = false;
      continue;
    }
    if (inMath) {
      out.push(line.includes("$$") ? "fence" : "math");
      if (line.includes("$$")) inMath = false;
      continue;
    }
    if (FENCE.test(line)) {
      out.push("fence");
      inCode = true;
      continue;
    }
    if (t.startsWith("$$")) {
      const one = MARK.mathLine.test(line);
      out.push(one ? "math" : "fence");
      inMath = !one;
      continue;
    }
    if (table) {
      out.push("table");
      continue;
    }
    const heading = headingOf(line);
    if (heading) out.push(heading);
    else if (NUMBER.test(line)) out.push("ol");
    else if (BULLET.test(line)) out.push("li");
    else if (QUOTE.test(line)) out.push("quote");
    else out.push("p");
  }
  return out;
}

/** The marker a line of this kind opens with, indent and spaces and all; none for one that has none. */
export function markerOf(line: string, kind: LineKind): string {
  const re = kind.startsWith("h") ? HEAD : kind === "ol" ? NUMBER : kind === "li" ? BULLET : kind === "quote" ? QUOTE : null;
  return re?.exec(line)?.[0] ?? "";
}

/**
 * The blocks a writer thinks in, as the lines each runs from and to. Blank
 * lines separate them; a heading is always a block of its own; a fence or a
 * `$$` run is one block however many blank lines it holds.
 */
export function blockLines(lines: string[]): [number, number][] {
  const out: [number, number][] = [];
  let open = -1;
  const flush = (end: number) => {
    if (open >= 0) out.push([open, end]);
    open = -1;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    const fence = FENCE.test(line);
    if (fence || (t.startsWith("$$") && !MARK.mathLine.test(line))) {
      flush(i - 1);
      const from = i;
      while (++i < lines.length && !(fence ? FENCE.test(lines[i]) : lines[i].includes("$$")));
      out.push([from, Math.min(i, lines.length - 1)]);
    } else if (t === "") flush(i - 1);
    else if (HEAD.test(line)) {
      flush(i - 1);
      out.push([i, i]);
    } else if (open < 0) open = i;
  }
  flush(lines.length - 1);
  return out;
}
