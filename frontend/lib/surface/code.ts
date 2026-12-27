/**
 * The code editor's surface: a line to a row, highlighted, and the keys that
 * code is written with. Pairs of brackets and quotes, an indent carried on by
 * Enter, and the line commands VS Code has.
 */
import type { Language } from "../content";
import type { Line } from "../editor";
import { copyLines, deleteLines, lineSpan, lineText, moveLines, selectLines, selectNext, shiftLines, smartHome, toggleComment } from "../lineops";
import { Surface, type Hooks, type Key, type Row } from "./surface";
import { lineStart, mac, type Edit } from "./text";

const PAIRS: Record<string, string> = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'" };
const CLOSERS = new Set(Object.values(PAIRS));

const NO_INDENT = "no indent to take off";
const NO_LINES = "a blank line takes no indent";

type Tokens = (lines: string[]) => Line[];

export class CodeSurface extends Surface {
  /** the line last copied with nothing selected */
  private line: string | null = null;

  constructor(root: HTMLElement, caret: HTMLElement, hooks: Hooks, public language: Language, public tokens: Tokens) {
    super(root, caret, hooks);
  }

  protected rows(): Row[] {
    // a line that did not change is the same object, so its row is kept
    return this.tokens(this.text.split("\n")).map((line) => ({
      sig: line,
      text: line.text,
      make: () => {
        const row = document.createElement("div");
        row.className = "ed__ln";
        row.innerHTML = line.html || "<br>";
        return row;
      },
    }));
  }

  protected entry() { return 0; }

  protected typing(text: string): Edit | null {
    const at = this.sel.head;
    // over a closer that is already there
    if (CLOSERS.has(text) && this.text[at] === text) return { from: at, to: at, text: "", select: [at + 1, at + 1] };
    return PAIRS[text] ? { from: at, to: at, text: text + PAIRS[text], select: [at + 1, at + 1] } : null;
  }

  protected erasing(): Edit | null {
    const at = this.sel.head;
    const between = at > 0 && at < this.text.length && PAIRS[this.text[at - 1]] === this.text[at];
    return between ? { from: at - 1, to: at + 1, text: "", select: [at - 1, at - 1] } : null;
  }

  protected newline(): Edit {
    const before = this.text.slice(lineStart(this.text, this.from), this.from);
    const pad = before.match(/^[ \t]*/)![0];
    const opens = /[{([:]$/.test(before.trimEnd());
    const inner = "\n" + pad + (opens ? this.language.indent : "");
    // a block with its closer already beside the caret gets a line for its body
    const body = opens && CLOSERS.has(this.text[this.to] ?? "");
    const at = this.from + inner.length;
    return { from: this.from, to: this.to, text: inner + (body ? "\n" + pad : ""), select: [at, at] };
  }

  protected tab(by: 1 | -1): Edit {
    if (by > 0 && this.collapsed) return this.put(this.language.indent);
    return shiftLines(this.text, this.from, this.to, this.language.indent, by)
      ?? { from: this.from, to: this.from, text: "", select: [this.sel.anchor, this.sel.head], why: by > 0 ? NO_LINES : NO_INDENT };
  }

  protected home() { return smartHome(this.text, this.sel.head); }

  /**
   * The line commands VS Code users reach for without thinking. Ctrl on Windows
   * and Linux is ⌘ on a Mac, where Ctrl keeps the system's own text keys
   * (Ctrl+K, Ctrl+D, Ctrl+L).
   */
  key(e: Key): boolean {
    if (this.busy(e)) return false;
    const [v, s, t] = [this.text, this.from, this.to];
    const cmd = mac() ? e.metaKey : e.ctrlKey;
    const letter = e.key.toLowerCase();
    const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;

    let edit: Edit | null = null;
    let select: readonly [number, number] | null = null;
    /** why there may be neither */
    let why = "";
    if (e.altKey && !cmd && by) {
      edit = e.shiftKey ? copyLines(v, s, t, by) : moveLines(v, s, t, by);
      why = by < 0 ? "already the first line" : "already the last line";
    }
    else if (cmd && e.shiftKey && letter === "k") edit = deleteLines(v, s, t);
    else if (cmd && !e.altKey && (e.key === "/" || e.code === "Slash")) {
      edit = toggleComment(v, s, t, this.language.lineComment);
      why = "nothing here to comment out";
    }
    else if (cmd && !e.shiftKey && (e.key === "]" || e.key === "[")) {
      edit = shiftLines(v, s, t, this.language.indent, e.key === "]" ? 1 : -1);
      why = e.key === "]" ? NO_LINES : NO_INDENT;
    }
    else if (cmd && !e.shiftKey && letter === "l") select = selectLines(v, s, t);
    else if (cmd && !e.shiftKey && letter === "d") {
      select = selectNext(v, s, t);
      why = s === t ? "no word here to select" : "nowhere else in the code";
    }
    else return super.key(e);

    e.preventDefault();
    this.edit(edit);
    if (select) this.select(...select);
    else if (!edit) this.say(this.locked || why);
    return true;
  }

  /* With nothing selected, copy and cut take the whole line, as in VS Code, and
     pasting that line back puts it above the caret's line rather than inside it. */

  protected taken() {
    const what = super.taken();
    this.line = what ? null : lineText(this.text, this.from);
    return what ?? { from: this.from, to: this.to, text: this.line! };
  }

  protected cut(what: { from: number; to: number }): Edit {
    return what.from === what.to ? deleteLines(this.text, what.from, what.to) : super.cut(what);
  }

  protected paste(text: string) {
    if (!this.collapsed || text !== this.line) return super.paste(text);
    const [a] = lineSpan(this.text, this.from, this.from);
    this.edit({ from: a, to: a, text, select: [this.from + text.length, this.from + text.length] });
  }
}
