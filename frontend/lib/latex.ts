/**
 * A statement written as LaTeX, parsed into the same blocks markdown produces,
 * so a real statement file can be pasted in whole. The preamble is dropped;
 * anything else not understood is kept as the characters that were typed.
 */
import type { Align, Block, Resolve, Span } from "./content";
import { MACROS } from "./math";
import { imageBlock } from "./markdown";

/** `\textbf{…}` and its neighbours, as the mark each one leaves on a span. */
const MARKS: Record<string, Partial<Span>> = {
  textbf: { b: true },
  bf: { b: true },
  emph: { i: true },
  textit: { i: true },
  it: { i: true },
  texttt: { c: true },
  tt: { c: true },
  textsc: {},
  textrm: {},
  underline: { b: true },
};

/** Written for the typesetter, and of no interest to a reader. */
const NOISE = new Set([
  "documentclass", "usepackage", "label", "ref", "cite", "hspace", "vspace",
  "input", "include", "title", "author", "date", "setlength", "renewcommand",
  "newcommand", "captionsetup", "graphicspath",
]);

/** Commands that stand alone and mean nothing here. */
const BARE = new Set([
  "maketitle", "noindent", "centering", "par", "small", "footnotesize",
  "normalsize", "large", "Large", "clearpage", "newpage", "hline", "toprule",
]);

const SPACES = new Set([",", ":", ";", " ", "quad", "qquad", "hfill", "medskip", "bigskip", "smallskip"]);

const HEADINGS = new Set(["section", "subsection", "subsubsection", "paragraph", "subparagraph"]);

const LISTS = new Set(["itemize", "enumerate", "description"]);
const TABLES = new Set(["tabular", "tabular*", "array", "longtable"]);

/** A section is the top of a statement, so it sets against the page's own h1. */
const DEPTH: Record<string, number> = {
  section: 2,
  subsection: 3,
  subsubsection: 4,
  paragraph: 4,
  subparagraph: 4,
};
const CODE = new Set(["verbatim", "lstlisting", "Verbatim", "minted"]);
const MATHS = new Set(["equation", "equation*", "align", "align*", "displaymath", "gather", "gather*"]);

/** A numbered environment's body, as the display-mode one that keeps its rows and columns. */
const displayEnv = (name: string, body: string) =>
  name.startsWith("align")
    ? `\\begin{aligned}${body}\\end{aligned}`
    : name.startsWith("gather")
      ? `\\begin{gathered}${body}\\end{gathered}`
      : body;

/** `{…}` after a command, honouring the braces inside it. */
function braced(src: string, at: number): [string, number] {
  while (src[at] === " ") at += 1;
  if (src[at] !== "{") return ["", at];
  let depth = 0;
  for (let i = at; i < src.length; i++) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") {
      depth -= 1;
      if (depth === 0) return [src.slice(at + 1, i), i + 1];
    }
  }
  return [src.slice(at + 1), src.length];
}

/** `[…]` before the braces, when a command takes options nobody reads. */
function optional(src: string, at: number): number {
  if (src[at] !== "[") return at;
  const end = src.indexOf("]", at);
  return end === -1 ? at : end + 1;
}

/** The ligatures a reader expects to see set, not typed. */
const typeset = (t: string) =>
  t.replace(/---/g, "—").replace(/--/g, "–").replace(/``/g, "“").replace(/''/g, "”");

/** One line of LaTeX text as marked-up spans. Maths keeps its source. */
function latexSpans(text: string, mark: Partial<Span> = {}): Span[] {
  const out: Span[] = [];
  let buf = "";
  const flush = () => {
    if (buf !== "") out.push({ t: typeset(buf), ...mark });
    buf = "";
  };

  let i = 0;
  while (i < text.length) {
    const c = text[i];

    if (c === "$") {
      const end = text.indexOf("$", i + 1);
      if (end !== -1) {
        flush();
        out.push({ t: text.slice(i + 1, end).trim(), x: true, ...mark });
        i = end + 1;
        continue;
      }
    }

    // `\(…\)`, which is the same maths written the other conventional way
    if (c === "\\" && text[i + 1] === "(") {
      const end = text.indexOf("\\)", i + 2);
      if (end !== -1) {
        flush();
        out.push({ t: text.slice(i + 2, end).trim(), x: true, ...mark });
        i = end + 2;
        continue;
      }
    }

    if (c === "\\") {
      const name = /^[a-zA-Z]+/.exec(text.slice(i + 1))?.[0];
      if (!name) {
        // `\%`, `\$`, `\_`, `\{` … the character itself, and `\ ` a space
        buf += text[i + 1] ?? "";
        i += 2;
        continue;
      }
      const after = i + 1 + name.length;

      if (MARKS[name]) {
        const [body, next] = braced(text, after);
        flush();
        out.push(...latexSpans(body, { ...mark, ...MARKS[name] }));
        i = next;
        continue;
      }
      if (NOISE.has(name)) {
        i = braced(text, optional(text, after))[1];
        continue;
      }
      if (SPACES.has(name) || BARE.has(name)) {
        buf += SPACES.has(name) ? " " : "";
        i = after;
        continue;
      }
      buf += MACROS[name] ?? name;
      i = after;
      continue;
    }

    if (c === "~") {
      buf += " ";
      i += 1;
      continue;
    }
    if (c === "{" || c === "}") {
      i += 1;
      continue;
    }
    if (c === "%") break; // the rest of the line is a comment

    buf += c;
    i += 1;
  }

  flush();
  return out.length > 0 ? out : [{ t: "" }];
}

/** A dropped command leaves its surrounding space; empty paragraph lines go. */
function tidy(spans: Span[]): Span[] {
  const out = spans
    .map((s, i) => ({
      ...s,
      t: i === 0 ? s.t.replace(/^\s+/, "") : i === spans.length - 1 ? s.t.replace(/\s+$/, "") : s.t,
    }))
    .filter((s) => s.t !== "" || s.x);
  return out;
}

const strip = (line: string) => line.replace(/(^|[^\\])%.*$/, "$1").replace(/\\\\\s*$/, "");

const ENV = /^\\(begin|end)\s*\{([^}]*)\}/;
const GRAPHIC = /\\includegraphics\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/;
const CAPTION = /\\caption\s*\{([\s\S]*?)\}\s*$/m;

/** The rules a `tabular` draws for itself; the page draws its own instead. */
const RULE_CMD = /\\(?:hline|toprule|midrule|bottomrule|cline\s*\{[^}]*\})/g;
const LEAD_RULE = /^\s*(?:\\(?:hline|toprule|midrule|bottomrule|cline\s*\{[^}]*\})\s*)+/;

/** `\begin{tabular}{|l|c|r|}` — the letters are the alignment, the bars are not. */
function columnSpec(line: string): Align[] {
  const after = line.indexOf("}");
  if (after === -1) return [];
  const [spec] = braced(line, line.indexOf("{", after));
  return [...spec.replace(/[^lcrpX]/g, "")].map((c) =>
    c === "c" ? "c" : c === "r" ? "r" : "l",
  );
}

/**
 * The rows of a `tabular`. The first row is the header when a rule follows it,
 * which is what markdown says with a line of dashes.
 */
function tabular(body: string[], align: Align[]): Block | null {
  const src = body.map((l) => l.replace(/(^|[^\\])%.*$/, "$1")).join("\n");
  // a row ends at `\\`, wherever on the line it falls — a rule may follow it
  const chunks = src.split(/\\\\/);
  const rows: Span[][][] = [];
  let headed = false;

  chunks.forEach((chunk, i) => {
    // a rule standing before a row's first cell closes the row above it, and
    // a rule under the first row is how LaTeX says "that one was the header"
    if (LEAD_RULE.test(chunk) && i === 1 && rows.length === 1) headed = true;
    const text = chunk.replace(RULE_CMD, " ").trim();
    if (text === "") return;
    rows.push(text.split("&").map((c) => tidy(latexSpans(c.trim()))));
  });

  if (rows.length === 0) return null;
  return headed
    ? { k: "table", align, head: rows[0], rows: rows.slice(1) }
    : { k: "table", align, rows };
}

/** LaTeX into blocks, by the same line walk markdown uses. */
export function parseLatex(text: string, resolve?: Resolve): Block[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: Block[] = [];
  let para: string[] = [];
  let list: Span[][] | null = null;
  /** `enumerate` numbers its items; `itemize` and `description` do not */
  let ordered = false;

  const flushPara = () => {
    const joined = para.join(" ").trim();
    const s = tidy(latexSpans(joined));
    if (s.length > 0) out.push({ k: "p", s });
    para = [];
  };
  const flushList = () => {
    if (list && list.length)
      out.push({ k: "list", items: list, ...(ordered ? { n: true } : null) });
    list = null;
    ordered = false;
  };
  const flush = () => {
    flushPara();
    flushList();
  };

  /** Everything up to the matching `\end{name}`, and where it ended. */
  const until = (name: string, from: number): [string[], number] => {
    const body: string[] = [];
    let i = from;
    while (i < lines.length && !new RegExp(`^\\s*\\\\end\\s*\\{${name}\\}`).test(lines[i]))
      body.push(lines[i++]);
    return [body, i];
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = strip(raw).trim();

    const env = ENV.exec(line);
    if (env) {
      const [, which, name] = env;
      if (which === "end") continue;

      if (CODE.has(name)) {
        flush();
        const [body, end] = until(name, i + 1);
        out.push({ k: "code", t: body.join("\n") });
        i = end;
        continue;
      }
      if (MATHS.has(name)) {
        flush();
        const [body, end] = until(name.replace("*", "\\*"), i + 1);
        out.push({ k: "math", t: displayEnv(name, body.join("\n").trim()) });
        i = end;
        continue;
      }
      if (name === "figure" || name === "figure*") {
        flush();
        const [body, end] = until(name.replace("*", "\\*"), i + 1);
        const joined = body.join("\n");
        const file = GRAPHIC.exec(joined)?.[1];
        const cap = CAPTION.exec(joined)?.[1];
        if (file)
          out.push(
            imageBlock(file, "", cap ? latexSpans(cap).map((s) => s.t).join("") : undefined, resolve),
          );
        i = end;
        continue;
      }
      if (LISTS.has(name)) {
        flushPara();
        list = [];
        ordered = name === "enumerate";
        continue;
      }

      if (TABLES.has(name)) {
        flush();
        const [body, end] = until(name.replace("*", "\\*"), i + 1);
        const table = tabular(body, columnSpec(line));
        if (table) out.push(table);
        i = end;
        continue;
      }
      // center, document, and anything else: keep what is inside it
      continue;
    }

    if (line === "") {
      flushPara();
      continue;
    }

    const heading = new RegExp(`^\\\\(${[...HEADINGS].join("|")})\\*?\\s*\\{`).exec(line);
    if (heading) {
      flush();
      const [title] = braced(line, line.indexOf("{"));
      out.push({
        k: "h",
        t: latexSpans(title).map((s) => s.t).join("").trim(),
        lvl: DEPTH[heading[1]] ?? 3,
      });
      continue;
    }

    if (line.startsWith("$$") || line.startsWith("\\[")) {
      flush();
      const open = line.startsWith("$$") ? "$$" : "\\[";
      const close = open === "$$" ? "$$" : "\\]";
      const rest = line.slice(open.length);
      const shut = rest.indexOf(close);
      if (shut !== -1) {
        out.push({ k: "math", t: rest.slice(0, shut).trim() });
        continue;
      }
      const body = [rest];
      i += 1;
      while (i < lines.length && !lines[i].includes(close)) body.push(lines[i++]);
      if (i < lines.length) body.push(lines[i].slice(0, lines[i].indexOf(close)));
      out.push({ k: "math", t: body.join("\n").trim() });
      continue;
    }

    /* a graphic set in a line of prose keeps the prose on either side of it */
    if (GRAPHIC.test(line)) {
      let rest = line;
      for (let g = GRAPHIC.exec(rest); g; g = GRAPHIC.exec(rest)) {
        const before = rest.slice(0, g.index).trim();
        if (before) para.push(before);
        flush();
        out.push(imageBlock(g[1], "", undefined, resolve));
        rest = rest.slice(g.index + g[0].length);
      }
      const after = rest.trim();
      if (after) para.push(after);
      continue;
    }

    if (line.startsWith("\\item")) {
      flushPara();
      list = list ?? [];
      const body = line.replace(/^\\item\s*(\[[^\]]*\]\s*)?/, "");
      list.push(latexSpans(body));
      continue;
    }

    if (list) {
      // a continuation of the item above it
      const item = list[list.length - 1];
      if (item) list[list.length - 1] = [...item, { t: " " }, ...latexSpans(line)];
      else para.push(line);
      continue;
    }

    para.push(line);
  }

  flush();
  return out;
}
