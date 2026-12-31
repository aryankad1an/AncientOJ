/**
 * Colours for code that is read, not written: a snippet in a statement, an
 * entry or a comment. It is in one of the judge's languages, or in the
 * pseudocode a statement explains itself with. The editor has a tokeniser of
 * its own, which keeps up with typing; this one runs once over a short text.
 */
import { LANGUAGES, type Language } from "./content";

/** keyword, a type or a name the language comes with, a call, a string, a number or a constant, a comment */
type Tint = "k" | "t" | "f" | "s" | "n" | "c";
export type Piece = { t: string; k?: Tint };

/** what is written after the fence, for the languages whose own id it is not */
const NAMED: Record<string, string> = {
  c: "cpp20", cc: "cpp20", cpp: "cpp20", "c++": "cpp20", py: "python3", python: "python3", java: "java17", rs: "rust",
};
/** Nothing in it is code, by its writer's word. */
const PLAIN = new Set(["plain", "plaintext", "output", "none"]);
/** Said of anything that is in no language, pseudocode as much as a drawing: it is looked at like one not named. */
const UNSAID = new Set(["text", "txt", "pseudo", "pseudocode"]);

/** What gives a language away, where its writer did not say. */
const TELLS: [string, RegExp][] = [
  ["cpp20", /^\s*#\s*include\b|\bstd::|\bc(?:in|out)\s*[<>]{2}|\busing namespace\b|\bint main\s*\(/m],
  ["java17", /\bpublic\s+(?:static|class)\b|\bSystem\.(?:in|out)\b/],
  ["rust", /\bfn\s+\w+\s*[(<]|\blet\s+mut\b|\bprintln!/],
  ["python3", /^\s*(?:def\s+\w+\s*\(.*\).*:|from\s+\w+\s+import\b|import\s+\w+\s*$|elif\b.*:)|\bprint\(/m],
];

const words = (s: string) => s.split(" ");
const PSEUDO = new Set(words(
  "algorithm procedure function subroutine begin end if then else elif elseif endif while endwhile do done for foreach endfor each to downto step by in repeat until loop break continue return yield output print read let var const set swap and or not xor mod div",
));
const PSEUDO_TYPES = new Set(words("int integer real float double boolean bool string char"));
const CONSTANTS = new Set(words("true false null none nil nullptr infinity inf"));

const languageOf = (id: string) => LANGUAGES.find((l) => l.id === id);

function guess(text: string): Language | undefined {
  const told = TELLS.find(([, tell]) => tell.test(text));
  return told && languageOf(told[0]);
}

const STRING = `"(?:[^"\\\\\\n]|\\\\.)*"|'(?:[^'\\\\\\n]|\\\\.)*'`;
// a range such as 1..n is not one number
const REST = "(\\b\\d(?:\\w|\\.(?=\\d))*)|(#\\w+|[\\p{L}_][\\p{L}\\p{N}_]*)";
const HASH = new RegExp(`(#[^\\n]*)|("""[\\s\\S]*?"""|'''[\\s\\S]*?'''|${STRING})|${REST}`, "gu");
/** one character: a quote alone names a Rust lifetime, or parts the digits of a C++ number */
const CHAR = `"(?:[^"\\\\\\n]|\\\\.)*"|'(?:[^'\\\\\\n]|\\\\.[^'\\n]*)'`;
const SLASHES = new RegExp(`(//[^\\n]*|/\\*[\\s\\S]*?\\*/)|(${CHAR})|${REST.replace("\\w|", "'?\\w|")}`, "gu");
/** pseudocode is commented in whichever way its writer is used to */
const ANY = new RegExp(`(//[^\\n]*|/\\*[\\s\\S]*?\\*/|[▷►][^\\n]*|(?<=^|\\s)#\\s[^\\n]*)|(${STRING})|${REST}`, "gmu");

/**
 * A snippet in pieces, those that mean something in it with a tint. `named` is
 * what its writer put after the fence. Without that it is worked out, and what
 * does not look like code, such as a drawing or a few numbers, is left plain.
 */
export function tinted(text: string, named = ""): Piece[] {
  const lang = UNSAID.has(named) ? "" : named;
  if (PLAIN.has(lang)) return [{ t: text }];
  const language = languageOf(NAMED[lang] ?? lang) ?? guess(text);
  const keywords = language ? new Set(language.keywords) : PSEUDO;
  const types = language ? new Set([...language.types, ...language.builtins]) : PSEUDO_TYPES;
  const out: Piece[] = [];
  const add = (t: string, k?: Tint) => {
    if (!t) return;
    const last = out.at(-1);
    if (last && last.k === k) last.t += t;
    else out.push(k ? { t, k } : { t });
  };

  let at = 0;
  let keyed = false;
  for (const m of text.matchAll(!language ? ANY : language.lineComment === "#" ? HASH : SLASHES)) {
    const [token, comment, string, number, word] = m;
    add(text.slice(at, m.index));
    at = m.index + token.length;
    if (comment) add(token, "c");
    else if (string) add(token, "s");
    else if (number) add(token, "n");
    else {
      // pseudocode is written in capitals as often as not
      const said = language ? word : word.toLowerCase();
      const member = text[m.index - 1] === ".";
      if (word[0] === "#") add(word, language ? "k" : undefined);
      else if (CONSTANTS.has(word.toLowerCase())) add(word, "n");
      else if (!member && keywords.has(said)) {
        keyed = true;
        add(word, "k");
      } else if (!member && types.has(said)) add(word, "t");
      else add(word, /^!?\(/.test(text.slice(at, at + 2)) ? "f" : undefined);
    }
  }
  add(text.slice(at));

  const code = language || lang || (keyed && /[=(){}[\];:←≤≥]/.test(text));
  return code ? out : [{ t: text }];
}

/** The pieces line by line; one that runs over several, as a comment can, is cut at their ends. */
export function tintedLines(pieces: Piece[]): Piece[][] {
  const lines: Piece[][] = [[]];
  for (const p of pieces)
    p.t.split("\n").forEach((t, i) => {
      if (i) lines.push([]);
      if (t) lines.at(-1)!.push({ ...p, t });
    });
  return lines;
}
