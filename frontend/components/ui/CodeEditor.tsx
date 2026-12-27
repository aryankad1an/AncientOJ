"use client";

import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { flushSync } from "react-dom";
import { CompletionMenu, useCompletion } from "./Completions";
import { FindBar, useFind } from "./FindBar";
import { useReadOnly } from "./ReadOnly";
import { spot } from "./Spot";
import { tip } from "./Tip";
import type { Language } from "@/lib/content";
import {
  bracketAt,
  highlighter,
  lineOf,
  lineStarts,
  spanRows,
  visualWidth,
  type Block,
} from "@/lib/editor";
import {
  copyLines,
  deleteLines,
  lineSpan,
  lineText,
  moveLines,
  selectLines,
  selectNext,
  shiftLines,
  smartHome,
  toggleComment,
  type Edit,
} from "@/lib/lineops";
import { applyEdit, handleEditingKey } from "@/lib/textarea";

/** must match --edpad, --edpx and .ed__gut's width in globals.css */
const PAD = { x: 14, y: 12 };
const GUTTER = 54;
const TAB = 4;

/** Anything drawn on the grid behind the text. */
type Deco = { key: string; kind: string; line: number; col: number; len: number };

export function CodeEditor({
  value,
  onChange,
  language,
  onRun,
  onSubmit,
  ariaLabel = "Solution source",
  describedBy,
  inPage = false,
}: {
  value: string;
  onChange: (v: string) => void;
  language: Language;
  /** Cmd/Ctrl+Enter */
  onRun?: () => void;
  /** Cmd/Ctrl+Shift+Enter */
  onSubmit?: () => void;
  ariaLabel?: string;
  describedBy?: string;
  /** it stands in a page that scrolls: the wheel goes past it until it is clicked into */
  inPage?: boolean;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const typed = useRef<string | null>(null);
  const locked = useReadOnly();
  const scroll = useRef<HTMLDivElement>(null);
  const rule = useRef<HTMLSpanElement>(null);

  const [cell, setCell] = useState({ w: 7.2, h: 21 });
  const [view, setView] = useState({ w: 0, h: 0 });
  const [caret, setCaret] = useState({ line: 1, col: 1, at: 0 });

  /* --------------------------------------------------------- derived text */

  const lines = useMemo(() => value.split("\n"), [value]);
  const starts = useMemo(() => {
    const out = [0];
    for (let i = 0; i < lines.length - 1; i++) out.push(out[i] + lines[i].length + 1);
    return out;
  }, [lines]);

  /** word → highlight class, built once per language */
  const words = useMemo(() => {
    const m = new Map<string, string>();
    language.builtins.forEach((w) => m.set(w, "b"));
    language.types.forEach((w) => m.set(w, "t"));
    language.keywords.forEach((w) => m.set(w, "k"));
    return m;
  }, [language]);

  // each keystroke tokenises only the lines it touched
  const [tokenise] = useState(highlighter);
  const index = useMemo(() => tokenise(lines, language, words), [tokenise, lines, language, words]);

  /* the canvas is sized to the text, so one scroller moves gutter, marks and textarea together */
  const cols = useMemo(() => lines.reduce((n, l) => Math.max(n, visualWidth(l, TAB)), 0), [lines]);

  const pair = useMemo(() => bracketAt(caret.at, index, starts), [caret.at, index, starts]);

  /* ------------------------------------------------------------- measure */

  /* Monospace and no wrapping, so the caret's position is arithmetic. Measured
     through an observer: the webfont is `display: swap`, so real metrics arrive
     after first paint, and the pane may still be collapsed at mount. */
  useLayoutEffect(() => {
    const el = rule.current;
    if (!el) return;

    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0) return;
      const w = r.width / 40;
      const h = r.height;
      // same value means same object, or the observer would loop on itself
      setCell((c) => (Math.abs(c.w - w) < 0.01 && Math.abs(c.h - h) < 0.01 ? c : { w, h }));
    };

    let live = true;
    void document.fonts?.ready.then(() => live && measure());

    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      live = false;
      ro.disconnect();
    };
  }, []);

  /* never smaller than the viewport, or clicking past the last line lands on nothing */
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setView((v) => (v.w === w && v.h === h ? v : { w, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* The wheel over the code is the code's, even at its ends and even when it is
     short enough not to scroll at all. `overscroll-behavior: contain` says so in
     CSS, but only for a box that overflows, and Safari reads it loosely even
     then; this says it in every browser. Sideways is left to the CSS. In a page
     it is the page's, unless the code is being worked on and has more to show. */
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // a pinch, or sideways
      if (canScrollInside(e.target, el, e.deltaY)) return;
      const end = el.scrollHeight - el.clientHeight;
      if (inPage && (end <= 0 || !el.contains(document.activeElement))) return;
      if ((e.deltaY < 0 && el.scrollTop <= 0) || (e.deltaY > 0 && el.scrollTop >= end - 1)) {
        e.preventDefault();
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [inPage]);

  /* ------------------------------------------------------------ movement */

  const track = useCallback(() => {
    const el = ta.current;
    if (!el) return;
    const pos = el.selectionStart;
    const line = lineOf(el.value === value ? starts : lineStarts(el.value), pos);
    const col = pos - el.value.lastIndexOf("\n", pos - 1);
    setCaret(old => old.at === pos && old.line === line + 1 && old.col === col
      ? old : { line: line + 1, col, at: pos });
  }, [value, starts]);

  // A press moves the caret at once, and a drag moves it on every frame, but
  // React's select event waits for the release. Follow the selection itself, in
  // the frame the browser paints the caret, so the line band, the gutter number
  // and the bracket marks never trail it. `flushSync`: a state update made
  // outside React's own events would otherwise be painted a frame late.
  const follow = useRef(track);
  useLayoutEffect(() => {
    follow.current = track;
  }, [track]);
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    let frame = 0;
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => flushSync(follow.current));
    };
    const onSelection = () => document.activeElement === el && soon();
    const onDrag = (e: PointerEvent) => e.buttons && soon();
    document.addEventListener("selectionchange", onSelection);
    el.addEventListener("pointerdown", soon);
    el.addEventListener("pointermove", onDrag);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("selectionchange", onSelection);
      el.removeEventListener("pointerdown", soon);
      el.removeEventListener("pointermove", onDrag);
    };
  }, []);

  // Switching drafts, uploading or applying a template replaces the value
  // without firing an input event. Reset the scroll and active line together.
  useLayoutEffect(() => {
    const el = ta.current;
    const edited = typed.current === value;
    typed.current = null;
    if (!el || edited) return;
    el.setSelectionRange(0, 0);
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollLeft = 0;
    track();
  }, [track, value]);

  /** Bring an offset into view. The textarea does not scroll — the one scroller does. */
  const revealAt = useCallback(
    (offset: number) => {
      const sc = scroll.current;
      if (!sc) return;
      const line = lineOf(starts, offset);
      const col = offset - starts[line];

      const top = PAD.y + line * cell.h;
      if (top < sc.scrollTop) sc.scrollTop = top;
      else if (top + cell.h > sc.scrollTop + sc.clientHeight) {
        sc.scrollTop = top + cell.h - sc.clientHeight;
      }

      // the gutter is pinned over the left edge, so the caret has to clear it
      const left = GUTTER + PAD.x + visualWidth(lines[line].slice(0, col), TAB) * cell.w;
      if (left - GUTTER < sc.scrollLeft) {
        sc.scrollLeft = Math.max(left - GUTTER - 4 * cell.w, 0);
      } else if (left + cell.w > sc.scrollLeft + sc.clientWidth) {
        sc.scrollLeft = left + cell.w - sc.clientWidth + 4 * cell.w;
      }
    },
    [starts, cell, lines],
  );

  /* --------------------------------------------------- completion & find */

  const completion = useCompletion({
    language,
    target: ta,
    value,
    index,
    onAccepted: track,
  });

  const find = useFind({ value, target: ta, caret: caret.at, reveal: revealAt });

  /* --------------------------------------------------------- decorations */

  const decos = useMemo(() => {
    const out: Deco[] = [];

    find.matches.forEach((m, i) => {
      spanRows(value, m.from, m.to, starts).forEach((r, k) =>
        out.push({ key: `f${i}.${k}`, kind: i === find.index ? "now" : "hit", ...r }),
      );
    });

    if (pair) {
      /* the key carries the role too: same keys across a bracket jump would not replay the pop */
      const mark = (p: number, kind: string) => {
        const line = lineOf(starts, p);
        out.push({ key: `b.${kind}.${p}`, kind, line, col: p - starts[line], len: 1 });
      };
      if (pair.b === null) mark(pair.a, "bad");
      else {
        mark(pair.a, "here");
        mark(pair.b, "there");
      }
    }

    return out;
  }, [find.matches, find.index, pair, value, starts]);

  /* ------------------------------------------------------------ keyboard */

  /** Makes a line command's edit and keeps the caret in view. */
  const edit = (el: HTMLTextAreaElement, e: Edit | null) => {
    if (!e) return;
    applyEdit(el, e);
    track();
    revealAt(e.sel[1]);
  };

  const select = (el: HTMLTextAreaElement, [a, b]: readonly [number, number]) => {
    el.setSelectionRange(a, b);
    track();
    revealAt(b);
  };

  /**
   * The line commands VS Code users reach for without thinking. Ctrl on Windows
   * and Linux is ⌘ on a Mac, where Ctrl keeps the system's own text keys
   * (Ctrl+K, Ctrl+D, Ctrl+L). ⌘↵ and ⇧⌘↵ stay run and submit, as on the bar.
   */
  const lineCommand = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const { selectionStart: s, selectionEnd: t, value: v } = el;
    const cmd = mac() ? e.metaKey : e.ctrlKey;
    const key = e.key.toLowerCase();
    const vertical = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;

    let done = true;
    if (e.altKey && !cmd && vertical) {
      edit(el, e.shiftKey ? copyLines(v, s, t, vertical) : moveLines(v, s, t, vertical));
    } else if (cmd && e.shiftKey && key === "k") {
      edit(el, deleteLines(v, s, t));
    } else if (cmd && !e.altKey && (e.key === "/" || e.code === "Slash")) {
      edit(el, toggleComment(v, s, t, language.lineComment));
    } else if (cmd && !e.shiftKey && (e.key === "]" || e.key === "[")) {
      edit(el, shiftLines(v, s, t, language.indent, e.key === "]" ? 1 : -1));
    } else if (cmd && !e.shiftKey && key === "l") {
      select(el, selectLines(v, s, t));
    } else if (cmd && !e.shiftKey && key === "d") {
      const next = selectNext(v, s, t);
      if (next) select(el, next);
    } else if (e.key === "Home" && !cmd && !e.altKey) {
      const to = smartHome(v, el.selectionDirection === "backward" ? s : t);
      // with Shift the far end stays put, as it does for every other key
      const anchor = el.selectionDirection === "backward" ? t : s;
      if (e.shiftKey) el.setSelectionRange(Math.min(to, anchor), Math.max(to, anchor), to < anchor ? "backward" : "forward");
      else el.setSelectionRange(to, to);
      track();
      revealAt(to);
    } else {
      done = false;
    }

    if (done) {
      e.preventDefault();
      completion.close();
    }
    return done;
  };

  /* With nothing selected, copy and cut take the whole line, as in VS Code, and
     pasting that line back puts it above the caret's line rather than inside it. */
  const lineClip = useRef<string | null>(null);

  const onCopyOrCut = (e: ClipboardEvent<HTMLTextAreaElement>, cut: boolean) => {
    const el = e.currentTarget;
    const { selectionStart: s, selectionEnd: t, value: v } = el;
    if (s !== t) {
      lineClip.current = null;
      return;
    }
    e.preventDefault();
    const text = lineText(v, s);
    e.clipboardData.setData("text/plain", text);
    lineClip.current = text;
    if (cut && !locked) edit(el, deleteLines(v, s, t));
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (locked) return;
    const el = e.currentTarget;
    const { selectionStart: s, selectionEnd: t, value: v } = el;
    const text = e.clipboardData.getData("text/plain");
    if (s !== t || lineClip.current === null || text !== lineClip.current) return;
    e.preventDefault();
    const [a] = lineSpan(v, s, s);
    edit(el, { from: a, to: a, text, sel: [s + text.length, s + text.length] });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    const mod = e.metaKey || e.ctrlKey;

    if (mod && e.key.toLowerCase() === "f") {
      e.preventDefault();
      completion.close();
      return find.open();
    }
    if (mod && e.key === "Enter") {
      e.preventDefault();
      completion.close();
      (e.shiftKey ? onSubmit : onRun)?.();
      return;
    }
    if (mod && e.key.toLowerCase() === "s") {
      e.preventDefault(); // the draft is already saved; don't offer the page
      return;
    }

    // the rest type something, but for the keys that leave
    if (!locked && (lineCommand(e) || completion.onKeyDown(e))) return;

    if (e.key === "Escape" && find.isOpen) {
      e.preventDefault();
      return find.close();
    }

    if (e.key === "Escape" && !e.defaultPrevented) {
      // Tab indents source. Blurring here lets the next Tab leave the editor.
      e.currentTarget.blur();
      return;
    }
    if (!locked) handleEditingKey(e, e.currentTarget, language.indent);
  };

  // plain ASCII, the usual case, is one byte a character; only other text needs encoding
  const bytes = useMemo(() => (/^[\x00-\x7f]*$/.test(value) ? value.length : new TextEncoder().encode(value).length), [value]);

  /* more lines than fit */
  const tall = view.h > 0 && lines.length * cell.h + 2 * PAD.y > view.h;

  return (
    <div className="ed" data-in-page={inPage ? (tall ? "tall" : "") : undefined}>
      <span className="ed__rule" ref={rule} aria-hidden>
        {"M".repeat(40)}
      </span>

      {find.isOpen && (
        <div onKeyDown={find.onKeyDown}>
          <FindBar {...find.bar} />
        </div>
      )}

      <div className="ed__body" data-locked={locked ? "" : undefined} {...tip(locked)}>
        {/* one scroller for everything: the browser moves the gutter, the marks,
            the highlighting and the caret together, so nothing can lag behind */}
        <div className="ed__scroll" ref={scroll}>
          <div className="ed__rows">
            <div className="ed__gut" aria-hidden>
              <LineNumbers count={lines.length} />
              <span data-on {...spot("editor-line")} style={{ top: PAD.y + (caret.line - 1) * cell.h }}>{caret.line}</span>
            </div>

            <div
              className="ed__canvas"
              style={{
                // a couple of cells of slack so the last glyph is never clipped
                width: Math.max((cols + 2) * cell.w + 2 * PAD.x, view.w - GUTTER),
                height: Math.max(lines.length * cell.h + 2 * PAD.y, view.h),
              }}
            >
              <div className="ed__deco" aria-hidden>
                <Guides blocks={index.blocks} cell={cell} />
                <span className="ed__current" style={{ top: PAD.y + (caret.line - 1) * cell.h }} />
                {decos.map((d) => (
                  <span
                    key={d.key}
                    className="ed__d"
                    data-kind={d.kind}
                    style={{
                      top: PAD.y + d.line * cell.h,
                      left: PAD.x + visualWidth(lines[d.line].slice(0, d.col), TAB) * cell.w,
                      width: Math.max(d.len, 1) * cell.w,
                      height: cell.h,
                    }}
                  />
                ))}
              </div>

              <pre className="ed__hl" aria-hidden>
                <Highlight blocks={index.blocks} height={cell.h} />
              </pre>

              <textarea
                ref={ta}
                className="ed__ta"
                readOnly={!!locked}
                value={value}
                aria-label={ariaLabel}
                aria-describedby={describedBy}
                aria-autocomplete="list"
                aria-controls={completion.menu ? completion.id : undefined}
                aria-activedescendant={completion.menu ? `${completion.id}-${completion.pick}` : undefined}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                wrap="off"
                onChange={(e) => {
                  typed.current = e.target.value;
                  onChange(e.target.value);
                  track();
                  const input = e.nativeEvent as InputEvent;
                  if (input.isComposing || input.inputType === "insertFromPaste") completion.close();
                  else completion.suggest();
                  revealAt(e.target.selectionStart);
                }}
                onKeyDown={onKeyDown}
                onKeyUp={(e) => {
                  track();
                  revealAt(e.currentTarget.selectionStart);
                }}
                onSelect={track}
                onCopy={(e) => onCopyOrCut(e, false)}
                onCut={(e) => onCopyOrCut(e, true)}
                onPaste={onPaste}
                onClick={() => {
                  track();
                  completion.close();
                }}
                onBlur={completion.close}
              />
            </div>
          </div>
        </div>
        {completion.menu && (
          <CompletionMenu
            id={completion.id}
            menu={completion.menu}
            pick={completion.pick}
            scroller={scroll}
            x={GUTTER + PAD.x + visualWidth(value.slice(value.lastIndexOf("\n", completion.menu.start - 1) + 1, completion.menu.start), TAB) * cell.w}
            y={PAD.y + lineOf(starts, completion.menu.pos) * cell.h}
            lineHeight={cell.h}
            onAccept={completion.accept}
          />
        )}
      </div>

      <div className="ed__foot mono dim">
        <span>{language.label}</span>
        <span>
          ln {caret.line} · col {caret.col}
        </span>
        {inPage && tall && <span className="ed__cue">click to scroll</span>}
        <span>
          {lines.length} {lines.length === 1 ? "line" : "lines"} · {bytes} B
        </span>
      </div>
    </div>
  );
}

// Let React skip unchanged blocks. The highlighter keeps every block a change
// did not touch, even when lines above it came or went, so a normal edit only
// replaces a few dozen lines of token markup, without depending on scroll
// events to paint the rest.
const Highlight = memo(function Highlight({ blocks, height }: { blocks: Block[]; height: number }) {
  return blocks.map((b) => <Lines key={b.id} rows={b.rows} height={height} />);
});

const Lines = memo(function Lines({ rows, height }: { rows: Block["rows"]; height: number }) {
  const html = rows.map((r) => r.html).join("\n");
  return <code style={{ height: rows.length * height }} dangerouslySetInnerHTML={{ __html: html }} />;
});

const LineNumbers = memo(function LineNumbers({ count }: { count: number }) {
  return Array.from({ length: count }, (_, i) => i + 1).join("\n");
});

/** How many indent levels a line's leading whitespace makes. */
const depthOf = (text: string) => Math.floor(visualWidth(text.match(/^[ \t]*/)?.[0] ?? "", TAB) / TAB);

// Drawn block by block, like the highlighting, so a keystroke redraws only the
// strips of the block it touched; a line added above just moves the rest down.
const Guides = memo(function Guides({ blocks, cell }: { blocks: Block[]; cell: { w: number; h: number } }) {
  let row = 0;
  let before = 0;
  return blocks.map((b, i) => {
    const top = row;
    const into = before;
    row += b.rows.length;
    // a blank line takes the depth of the last line above it that is not blank
    const last = b.rows.findLast((r) => r.text !== "");
    if (last) before = depthOf(last.text);
    return (
      <span key={b.id} className="ed__guides" style={{ top: PAD.y + top * cell.h, left: PAD.x }}>
        <Strips rows={b.rows} before={into} end={i === blocks.length - 1} cell={cell} />
      </span>
    );
  });
});

// Adjacent lines of equal depth share a single strip, regardless of nesting.
const Strips = memo(function Strips({ rows, before, end, cell }: {
  rows: Block["rows"];
  /** the depth a blank first line takes */
  before: number;
  /** the block holds the file's last line, which is never carried */
  end: boolean;
  cell: { w: number; h: number };
}) {
  const groups: { start: number; rows: number; depth: number }[] = [];
  let previous = before;
  for (let i = 0; i < rows.length; i++) {
    const text = rows[i].text;
    const depth = text === "" && !(end && i === rows.length - 1) ? previous : depthOf(text);
    previous = depth;
    if (!depth) continue;
    const group = groups.at(-1);
    if (group && group.depth === depth && group.start + group.rows === i) group.rows++;
    else groups.push({ start: i, rows: 1, depth });
  }
  return groups.map(({ start, rows, depth }) => (
    <span key={start} className="ed__guide" style={{
      top: start * cell.h, height: rows * cell.h,
      width: depth * TAB * cell.w, backgroundSize: `${TAB * cell.w}px 100%`,
    }} />
  ));
});

/** Something between the pointer and the editor's scroller that can still move that way, such as the completion list. */
function canScrollInside(target: EventTarget | null, scroller: HTMLElement, dy: number) {
  for (let n = target instanceof Element ? target : null; n && n !== scroller; n = n.parentElement) {
    if (n.scrollHeight <= n.clientHeight || !/(auto|scroll)/.test(getComputedStyle(n).overflowY)) continue;
    if (dy < 0 ? n.scrollTop > 0 : n.scrollTop < n.scrollHeight - n.clientHeight - 1) return true;
  }
  return false;
}

/** ⌘ is the command key on Apple's systems, Ctrl everywhere else. */
const mac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
