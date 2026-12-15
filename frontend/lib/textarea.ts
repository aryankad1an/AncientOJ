/** Editing a textarea's text through the DOM. Not pure, and not component logic either. */

const PAIRS: Record<string, string> = {
  "(": ")",
  "[": "]",
  "{": "}",
  '"': '"',
  "'": "'",
};

const CLOSERS = new Set(Object.values(PAIRS));

/** React installs its own `value` setter; this is the one underneath it. */
const nativeValue =
  typeof HTMLTextAreaElement === "undefined"
    ? undefined
    : Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;

/**
 * Writes through `execCommand`, the only way to keep the browser's undo stack
 * intact in a controlled textarea. It is refused whenever the document does not
 * hold focus and reports success either way, so the write is checked; the
 * fallback assigns through the native setter, since a plain `ta.value = …` is
 * invisible to React's value tracker.
 */
export function write(
  ta: HTMLTextAreaElement,
  start: number,
  end: number,
  text: string,
) {
  ta.focus();
  ta.setSelectionRange(start, end);

  const before = ta.value;
  const wanted = before.slice(0, start) + text + before.slice(end);
  // deprecated, so it may one day be gone; the fallback below covers that too
  document.execCommand?.("insertText", false, text);
  if (ta.value === wanted) return;

  nativeValue?.call(ta, wanted);
  ta.setSelectionRange(start + text.length, start + text.length);
  ta.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Makes one of `lib/lineops`' edits, as one step of undo, and selects what it says. */
export function applyEdit(ta: HTMLTextAreaElement, e: { from: number; to: number; text: string; sel: readonly [number, number] }) {
  write(ta, e.from, e.to, e.text);
  ta.setSelectionRange(e.sel[0], e.sel[1]);
}

/** The line the offset sits on, as [start, end) excluding the newline. */
function lineRange(v: string, from: number, to: number) {
  const start = v.lastIndexOf("\n", from - 1) + 1;
  const nl = v.indexOf("\n", to);
  return [start, nl === -1 ? v.length : nl] as const;
}

/**
 * The keys that change text rather than move through it: indent, newline,
 * bracket pairs. Returns true when it handled the key.
 */
export function handleEditingKey(
  e: {
    key: string;
    shiftKey: boolean;
    preventDefault: () => void;
  },
  ta: HTMLTextAreaElement,
  indent: string,
): boolean {
  const { selectionStart: s, selectionEnd: t, value: v } = ta;

  if (e.key === "Tab") {
    e.preventDefault();
    if (s === t && !e.shiftKey) {
      write(ta, s, t, indent);
      return true;
    }
    // whole-line shift for a selection, or a dedent
    const [from, to] = lineRange(v, s, t);
    const block = v.slice(from, to);
    const next = e.shiftKey
      ? block.replace(new RegExp(`^(${indent}|\\t| {1,4})`, "gm"), "")
      : block.replace(/^/gm, indent);
    write(ta, from, to, next);
    ta.setSelectionRange(from, from + next.length);
    return true;
  }

  if (e.key === "Enter") {
    const from = v.lastIndexOf("\n", s - 1) + 1;
    const pad = v.slice(from, s).match(/^[ \t]*/)?.[0] ?? "";
    const opensBlock = /[{([:]$/.test(v.slice(from, s).trimEnd());
    const inner = pad + (opensBlock ? indent : "");
    // an opened block with its closer already next to the caret gets a body
    const closesAfter = CLOSERS.has(v[s] ?? "") && opensBlock;
    e.preventDefault();
    write(ta, s, t, "\n" + inner + (closesAfter ? "\n" + pad : ""));
    const caret = 1 + s + inner.length;
    ta.setSelectionRange(caret, caret);
    return true;
  }

  // typing over a closer the editor itself added
  if (CLOSERS.has(e.key) && s === t && v[s] === e.key) {
    e.preventDefault();
    ta.setSelectionRange(s + 1, s + 1);
    return true;
  }

  if (PAIRS[e.key] && s === t) {
    e.preventDefault();
    write(ta, s, t, e.key + PAIRS[e.key]);
    ta.setSelectionRange(s + 1, s + 1);
    return true;
  }

  if (e.key === "Backspace" && s === t && PAIRS[v[s - 1]] === v[s]) {
    e.preventDefault();
    write(ta, s - 1, s + 1, "");
    return true;
  }

  return false;
}
