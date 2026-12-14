/**
 * LaTeX set by KaTeX, as markup. KaTeX lays out what TeX would: matrices,
 * cases, aligned rows, big operators with their limits, stretchy delimiters.
 * It reads nothing as a link or a command to the page (`trust` is off), and a
 * formula it cannot read is shown as typed, in the accent, with the reason on hover.
 */
import katex from "katex";

/** a page re-sets the same formulas as it is typed into; the last few hundred are kept */
const cache = new Map<string, string>();
const KEEP = 500;

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderMath(src: string, display = false): string {
  const key = `${display ? "D" : "I"}${src}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let html: string;
  try {
    html = katex.renderToString(src, {
      displayMode: display,
      throwOnError: false,
      errorColor: "var(--accent)",
      output: "htmlAndMathml",
      strict: "ignore",
      trust: false,
      // a size or a run of macros nobody writes on purpose
      maxSize: 20,
      maxExpand: 500,
    });
  } catch {
    // what `throwOnError` does not cover: nesting deep enough to run out of stack
    html = `<span class="katex-error" title="too deeply nested to set">${escape(src)}</span>`;
  }
  if (cache.size >= KEEP) cache.delete(cache.keys().next().value!);
  cache.set(key, html);
  return html;
}
