/**
 * LaTeX maths, parsed into a small tree the page sets itself. The subset is the
 * one a competitive-programming statement uses; anything outside it is set as
 * the characters that were typed. `latexToText` gives the same source as one
 * plain line, for an `aria-label` or a word count.
 */

/* ------------------------------------------------------------------ tables */

/** The macros a competitive-programming statement actually uses. */
export const MACROS: Record<string, string> = {
  le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠",
  times: "×", cdot: "·", div: "÷", pm: "±", mp: "∓", ll: "≪", gg: "≫",
  ast: "∗", star: "⋆", circ: "∘", bullet: "•",
  infty: "∞", partial: "∂", nabla: "∇", angle: "∠", perp: "⊥", parallel: "∥",
  in: "∈", notin: "∉", ni: "∋", subseteq: "⊆", subset: "⊂", supseteq: "⊇",
  supset: "⊃", cup: "∪", cap: "∩", setminus: "∖", oplus: "⊕", otimes: "⊗",
  emptyset: "∅", varnothing: "∅", forall: "∀", exists: "∃", neg: "¬",
  equiv: "≡", approx: "≈", sim: "∼", simeq: "≃", cong: "≅", propto: "∝",
  to: "→", rightarrow: "→", leftarrow: "←", leftrightarrow: "↔", mapsto: "↦",
  implies: "⇒", impliedby: "⇐", iff: "⇔", Rightarrow: "⇒", Leftarrow: "⇐",
  ldots: "…", dots: "…", cdots: "⋯", vdots: "⋮", ddots: "⋱",
  lfloor: "⌊", rfloor: "⌋", lceil: "⌈", rceil: "⌉", langle: "⟨", rangle: "⟩",
  lvert: "|", rvert: "|", vert: "|", mid: "∣", land: "∧", lor: "∨",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε",
  zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ",
  lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ",
  tau: "τ", upsilon: "υ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Delta: "Δ", Gamma: "Γ", Sigma: "Σ", Omega: "Ω", Phi: "Φ", Psi: "Ψ",
  Lambda: "Λ", Theta: "Θ", Pi: "Π", Xi: "Ξ", Upsilon: "Υ",
};

/** Set upright, the way an operator name is, and never in the variable italic. */
const NAMES = new Set([
  "log", "ln", "lg", "exp", "max", "min", "gcd", "lcm", "deg", "det", "dim",
  "sin", "cos", "tan", "arg", "bmod", "pmod", "mod", "lim", "sup", "inf",
]);

/** Grows on its own line, and takes its limits above and below when it does. */
const BIG: Record<string, string> = {
  sum: "Σ", prod: "Π", coprod: "∐", int: "∫", iint: "∬", oint: "∮",
  bigcup: "⋃", bigcap: "⋂", bigoplus: "⨁", bigvee: "⋁", bigwedge: "⋀",
};

const FENCE_OPEN: Record<string, string> = {
  "(": "(", "[": "[", "\\{": "{", "|": "|", "\\lfloor": "⌊", "\\lceil": "⌈",
  "\\langle": "⟨", "\\lvert": "|", "\\vert": "|", ".": "",
};

const FENCE_CLOSE: Record<string, string> = {
  ")": ")", "]": "]", "\\}": "}", "|": "|", "\\rfloor": "⌋", "\\rceil": "⌉",
  "\\rangle": "⟩", "\\rvert": "|", "\\vert": "|", ".": "",
};

/** What sits either side of a symbol: a relation breathes, a comma does not. */
const REL = new Set("=≤≥≠≡≈∼≃≅∈∉∋⊆⊂⊇⊃→←↔↦⇒⇐⇔≪≫<>∝∣");
const BIN = new Set("+−×·÷±∓∪∩∖⊕⊗∗⋆∘∧∨");
const PUNC = new Set(",;");
/** An ellipsis stands between two things and needs air on both sides. */
const DOTS = new Set("…⋯⋮⋱");

type Spacing = "rel" | "bin" | "punc" | "dots";

export type MathNode =
  | { k: "var"; t: string }
  | { k: "num"; t: string }
  | { k: "txt"; t: string }
  | { k: "sym"; t: string; sp?: Spacing; big?: boolean }
  | { k: "frac"; num: MathNode[]; den: MathNode[] }
  | { k: "sqrt"; body: MathNode[] }
  | { k: "script"; base: MathNode; sup?: MathNode[]; sub?: MathNode[] }
  | { k: "fence"; open: string; close: string; body: MathNode[] }
  | { k: "space"; wide?: boolean };

const spacingOf = (ch: string): Spacing | undefined =>
  REL.has(ch)
    ? "rel"
    : BIN.has(ch)
      ? "bin"
      : DOTS.has(ch)
        ? "dots"
        : PUNC.has(ch)
          ? "punc"
          : undefined;

const sym = (t: string): MathNode => ({ k: "sym", t, sp: spacingOf(t) });

/* ------------------------------------------------------------------- lexer */

type Tok =
  /** a `\command`, without the backslash */
  | { k: "cmd"; v: string }
  | { k: "chr"; v: string }
  /** the argument of `\text` and its neighbours, exactly as it was written */
  | { k: "txt"; v: string }
  | { k: "open" }
  | { k: "close" }
  | { k: "sup" }
  | { k: "sub" };

/** ASCII the source writes one way and the page sets another. */
const GLYPH: Record<string, string> = { "-": "−", "*": "∗", "'": "′" };

/**
 * Commands whose argument is words, not notation. Their braces are read
 * verbatim: elsewhere a space in a formula is dropped, which would run the
 * words of `\text{the sum of } n` into each other.
 */
const VERBATIM = new Set(["text", "mathrm", "operatorname", "mathbf", "textbf", "textit"]);

/** The balanced `{…}` starting at `at`, and where it ended. */
function raw(src: string, at: number): [string, number] | null {
  let j = at;
  while (src[j] === " ") j += 1;
  if (src[j] !== "{") return null;
  let depth = 0;
  for (let k = j; k < src.length; k++) {
    if (src[k] === "{") depth += 1;
    else if (src[k] === "}") {
      depth -= 1;
      if (depth === 0) return [src.slice(j + 1, k), k + 1];
    }
  }
  return [src.slice(j + 1), src.length];
}

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];

    if (c === "\\") {
      const name = /^[a-zA-Z]+/.exec(src.slice(i + 1))?.[0];
      if (name) {
        const words = VERBATIM.has(name) ? raw(src, i + 1 + name.length) : null;
        if (words) {
          out.push({ k: "txt", v: words[0] });
          i = words[1];
          continue;
        }
        out.push({ k: "cmd", v: name });
        i += 1 + name.length;
        continue;
      }
      // an escaped character: `\{`, `\%`, `\ ` and the thin spaces
      out.push({ k: "cmd", v: src[i + 1] ?? "" });
      i += 2;
      continue;
    }

    if (c === "{") { out.push({ k: "open" }); i += 1; continue; }
    if (c === "}") { out.push({ k: "close" }); i += 1; continue; }
    if (c === "^") { out.push({ k: "sup" }); i += 1; continue; }
    if (c === "_") { out.push({ k: "sub" }); i += 1; continue; }

    if (/\s/.test(c)) { i += 1; continue; }

    out.push({ k: "chr", v: GLYPH[c] ?? c });
    i += 1;
  }
  return out;
}

/* ------------------------------------------------------------------ parser */

type Cursor = { toks: Tok[]; at: number; depth: number };

/**
 * How far notation may nest. Far past any formula, and well short of the stack:
 * the source is a stranger's, and one that overflowed would take the page with it.
 */
const MAX_DEPTH = 100;

/** A table's own entry: `\constructor` names something every object has. */
const own = <T,>(table: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;

const peek = (c: Cursor) => c.toks[c.at];

/** The next thing a script or a `\frac` half attaches to: a group, or one atom. */
function argument(c: Cursor): MathNode[] {
  const tok = peek(c);
  if (!tok) return [];
  if (tok.k === "open") {
    c.at += 1;
    const body = row(c, true);
    if (peek(c)?.k === "close") c.at += 1;
    return body;
  }
  if (c.depth >= MAX_DEPTH) {
    c.at += 1;
    return [];
  }
  c.depth += 1;
  const one = atom(c);
  c.depth -= 1;
  return one ? [one] : [];
}

/** One thing, before any script attached to it. */
function atom(c: Cursor): MathNode | null {
  const tok = peek(c);
  if (!tok) return null;

  if (tok.k === "open") return { k: "fence", open: "", close: "", body: argument(c) };
  if (tok.k === "txt") { c.at += 1; return { k: "txt", t: tok.v }; }
  if (tok.k === "close") { c.at += 1; return null; }
  if (tok.k === "sup" || tok.k === "sub") { c.at += 1; return null; }

  if (tok.k === "chr") {
    const ch = tok.v;
    if (/[0-9]/.test(ch)) {
      let t = "";
      while (peek(c)?.k === "chr" && /[0-9.]/.test((peek(c) as { v: string }).v)) {
        t += (c.toks[c.at] as { v: string }).v;
        c.at += 1;
      }
      return { k: "num", t };
    }
    c.at += 1;
    if (/[a-zA-Z]/.test(ch)) return { k: "var", t: ch };
    if (ch === "(" || ch === "[") return sym(ch);
    return sym(ch);
  }

  // a command
  c.at += 1;
  const name = tok.v;

  if (name === "frac" || name === "dfrac" || name === "tfrac")
    return { k: "frac", num: argument(c), den: argument(c) };

  if (name === "sqrt") return { k: "sqrt", body: argument(c) };

  if (name === "text" || name === "mathrm" || name === "operatorname" || name === "mathbf")
    return { k: "txt", t: plain(argument(c)) };

  if (name === "left" || name === "right") {
    if (name === "right") return null; // handled by its `\left`
    const open = delim(c);
    const body = row(c, false, true);
    const close = peek(c)?.k === "cmd" && (peek(c) as { v: string }).v === "right"
      ? (c.at++, delim(c, true))
      : "";
    return { k: "fence", open, close, body };
  }

  if (name === "," || name === ":" || name === ";" || name === " ")
    return { k: "space" };
  if (name === "quad" || name === "qquad") return { k: "space", wide: true };
  if (name === "!") return null; // a negative thin space has no place here

  const big = own(BIG, name);
  if (big) return { k: "sym", t: big, big: true };
  if (NAMES.has(name)) return { k: "txt", t: name };
  const macro = own(MACROS, name);
  if (macro) return sym(macro);

  // unknown: set what was typed, upright, rather than drop it
  return { k: "txt", t: name };
}

/** The delimiter after `\left` or `\right`. */
function delim(c: Cursor, closing = false): string {
  const tok = peek(c);
  if (!tok) return "";
  c.at += 1;
  const table = closing ? FENCE_CLOSE : FENCE_OPEN;
  if (tok.k === "chr") return own(table, tok.v) ?? tok.v;
  if (tok.k === "cmd") return own(table, `\\${tok.v}`) ?? own(MACROS, tok.v) ?? tok.v;
  return "";
}

/** A run of atoms, with `^` and `_` folded onto the atom before them. */
function row(c: Cursor, inGroup = false, untilRight = false): MathNode[] {
  const out: MathNode[] = [];
  if (c.depth >= MAX_DEPTH) return out;
  c.depth += 1;

  while (c.at < c.toks.length) {
    const tok = peek(c) as Tok;
    if (inGroup && tok.k === "close") break;
    if (untilRight && tok.k === "cmd" && tok.v === "right") break;

    if (tok.k === "sup" || tok.k === "sub") {
      c.at += 1;
      const part = argument(c);
      const base = out.pop() ?? { k: "txt" as const, t: "" };
      const script =
        base.k === "script" ? base : { k: "script" as const, base, sup: undefined, sub: undefined };
      out.push(
        tok.k === "sup" ? { ...script, sup: part } : { ...script, sub: part },
      );
      continue;
    }

    const before = c.at;
    const node = atom(c);
    if (node) out.push(node);
    if (c.at === before) c.at += 1; // never spin on a token nothing consumed
  }

  c.depth -= 1;
  return out;
}

/** `x^2 + \frac{n}{2}` as a tree. */
export function parseMath(src: string): MathNode[] {
  return row({ toks: lex(src), at: 0, depth: 0 });
}

/* -------------------------------------------------------------- plain text */

const SUP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶",
  "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "(": "⁽", ")": "⁾", n: "ⁿ", i: "ⁱ",
};

const SUB: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆",
  "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "(": "₍", ")": "₎",
  a: "ₐ", e: "ₑ", i: "ᵢ", j: "ⱼ", k: "ₖ", m: "ₘ", n: "ₙ", p: "ₚ", r: "ᵣ",
  s: "ₛ", t: "ₜ", u: "ᵤ", v: "ᵥ", x: "ₓ",
};

const script = (body: string, table: Record<string, string>, mark: string) =>
  [...body].every((ch) => table[ch])
    ? [...body].map((ch) => table[ch]).join("")
    : `${mark}${body.length > 1 ? `(${body})` : body}`;

/** One node as text, for the places a tree cannot go. */
function flat(n: MathNode): string {
  switch (n.k) {
    case "frac":
      return `${plain(n.num)}/${plain(n.den)}`;
    case "sqrt":
      return `√${plain(n.body)}`;
    case "script":
      return (
        flat(n.base) +
        (n.sub ? script(plain(n.sub), SUB, "_") : "") +
        (n.sup ? script(plain(n.sup), SUP, "^") : "")
      );
    case "fence":
      return `${n.open}${plain(n.body)}${n.close}`;
    case "space":
      return " ";
    default:
      return n.t;
  }
}

/** A parsed run as one line of text. Relations keep the space around them. */
function plain(nodes: MathNode[]): string {
  return nodes
    .map((n, i) => {
      const t = flat(n);
      const spaced = n.k === "sym" && (n.sp === "rel" || n.sp === "bin");
      return spaced && i > 0 ? ` ${t} ` : t;
    })
    .join("")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** `1 \le n \le 2 \cdot 10^5` → `1 ≤ n ≤ 2 · 10⁵`, for labels and counting. */
export const latexToText = (src: string) => plain(parseMath(src));

/**
 * A constraint line as people write one: notation with words in it. Three
 * letters or more is a word and set upright; one or two is a variable and set
 * italic. A line that is already LaTeX is left alone.
 */
export const notation = (src: string) =>
  src.includes("\\") ? src : src.replace(/[A-Za-z]{3,}/g, (word) => `\\text{${word}}`);
