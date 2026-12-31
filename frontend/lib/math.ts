/**
 * LaTeX maths as one plain line, for an excerpt or a word count. What the page
 * shows is set in `tex.ts`. This knows the maths a competitive-programming
 * statement uses; anything outside it reads as the characters that were typed.
 */

/* ------------------------------------------------------------------ tables */

/** The macros a competitive-programming statement actually uses. */
const MACROS: Record<string, string> = {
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

/** The large operators, which are no delimiters. */
const BIG: Record<string, string> = {
  sum: "Σ", prod: "Π", coprod: "∐", int: "∫", iint: "∬", oint: "∮",
  bigcup: "⋃", bigcap: "⋂", bigoplus: "⨁", bigvee: "⋁", bigwedge: "⋀",
};

/** Relations, and what joins two terms: each has a space on either side. */
const AIRY = new Set("=≤≥≠≡≈∼≃≅∈∉∋⊆⊂⊇⊃→←↔↦⇒⇐⇔≪≫<>∝∣+−×·÷±∓∪∩∖⊕⊗∗⋆∘∧∨");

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

/** A piece of a formula as text, and what is lowered and raised after it. */
type Piece = { t: string; airy?: boolean; sub?: string; sup?: string };

/**
 * How far notation may nest. Far past any formula, and well short of the stack:
 * the source is a stranger's, and one that overflowed would take the page with it.
 */
const MAX_DEPTH = 100;

/** A table's own entry: `\constructor` names something every object has. */
const own = <T,>(table: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;

const peek = (c: Cursor): Tok | undefined => c.toks[c.at];

/** The next thing a script or a `\frac` half attaches to: a group, or one atom. */
function argument(c: Cursor): string {
  const tok = peek(c);
  if (!tok) return "";
  if (tok.k === "open") {
    c.at += 1;
    const body = row(c, true);
    if (peek(c)?.k === "close") c.at += 1;
    return body;
  }
  if (c.depth >= MAX_DEPTH) {
    c.at += 1;
    return "";
  }
  c.depth += 1;
  const one = atom(c);
  c.depth -= 1;
  return one ? line([one]) : "";
}

/** One thing, before any script attached to it. */
function atom(c: Cursor): Piece | null {
  const tok = peek(c);
  if (!tok) return null;
  if (tok.k === "open") return { t: argument(c) };

  c.at += 1;
  if (tok.k === "txt") return { t: tok.v };
  if (tok.k === "chr") {
    if (!/[0-9]/.test(tok.v)) return { t: tok.v, airy: AIRY.has(tok.v) };
    let t = tok.v;
    for (let next = peek(c); next?.k === "chr" && /[0-9.]/.test(next.v); next = peek(c)) {
      t += next.v;
      c.at += 1;
    }
    return { t };
  }
  if (tok.k !== "cmd") return null;

  switch (tok.v) {
    case "frac": case "dfrac": case "tfrac":
      return { t: `${argument(c)}/${argument(c)}` };
    case "sqrt":
      return { t: `√${argument(c)}` };
    case "text": case "mathrm": case "operatorname": case "mathbf":
      return { t: argument(c) };
    case "left": {
      const inside = delimiter(c) + row(c, false, true);
      const end = peek(c);
      if (end?.k !== "cmd" || end.v !== "right") return { t: inside };
      c.at += 1;
      return { t: inside + delimiter(c) };
    }
    case ",": case ":": case ";": case " ": case "quad": case "qquad":
      return { t: " " };
    // a `\right` is read by its `\left`, and a negative thin space has no place here
    case "right": case "!":
      return null;
  }
  const glyph = own(MACROS, tok.v) ?? own(BIG, tok.v);
  // unknown: what was typed, rather than nothing
  return glyph ? { t: glyph, airy: AIRY.has(glyph) } : { t: tok.v };
}

/** The delimiter after `\left` or `\right`; a `.` stands for none. */
function delimiter(c: Cursor): string {
  const tok = peek(c);
  if (tok) c.at += 1;
  if (tok?.k === "cmd") return own(MACROS, tok.v) ?? tok.v;
  return tok?.k === "chr" && tok.v !== "." ? tok.v : "";
}

/** A run of atoms, with `^` and `_` folded onto the atom before them. */
function row(c: Cursor, inGroup = false, untilRight = false): string {
  if (c.depth >= MAX_DEPTH) return "";
  c.depth += 1;

  const out: Piece[] = [];
  for (let tok = peek(c); tok; tok = peek(c)) {
    if (inGroup && tok.k === "close") break;
    if (untilRight && tok.k === "cmd" && tok.v === "right") break;
    if (tok.k === "sup" || tok.k === "sub") {
      c.at += 1;
      const script = argument(c);
      out.push({ ...(out.pop() ?? { t: "" }), airy: false, [tok.k]: script });
      continue;
    }
    const one = atom(c);
    if (one) out.push(one);
  }

  c.depth -= 1;
  return line(out);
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

/** Pieces as one line of text. */
function line(pieces: Piece[]): string {
  return pieces
    .map(({ t, airy, sub = "", sup = "" }, i) => {
      const whole = t + script(sub, SUB, "_") + script(sup, SUP, "^");
      return airy && i > 0 ? ` ${whole} ` : whole;
    })
    .join("")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** `1 \le n \le 2 \cdot 10^5` → `1 ≤ n ≤ 2 · 10⁵`. */
export const latexToText = (src: string) => row({ toks: lex(src), at: 0, depth: 0 });
