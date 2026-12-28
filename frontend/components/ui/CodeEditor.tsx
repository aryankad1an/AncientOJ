"use client";

import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { CompletionMenu, useCompletion } from "./Completions";
import { EditorSurface } from "./EditorSurface";
import { FindBar, useFind } from "./FindBar";
import { useReadOnly } from "./ReadOnly";
import { spot } from "./Spot";
import { tip } from "./Tip";
import type { Language } from "@/lib/content";
import { bracketAt, highlighter, lineOf, lineStarts, spanRows, visualWidth, type Block } from "@/lib/editor";
import { CodeSurface } from "@/lib/surface/code";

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
  autoFocus = false,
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
  /** it has the caret as it appears, for one that was just asked for */
  autoFocus?: boolean;
}) {
  const surface = useRef<CodeSurface>(null);
  const locked = useReadOnly();
  const scroll = useRef<HTMLDivElement>(null);
  const rule = useRef<HTMLSpanElement>(null);

  const [cell, setCell] = useState({ w: 7.2, h: 21 });
  const [view, setView] = useState({ w: 0, h: 0 });
  const [caret, setCaret] = useState({ line: 1, col: 1, at: 0 });

  /* --------------------------------------------------------- derived text */

  const lines = useMemo(() => value.split("\n"), [value]);
  const starts = useMemo(() => lineStarts(value), [value]);

  /** word → highlight class, built once per language */
  const words = useMemo(() => {
    const m = new Map<string, string>();
    language.builtins.forEach((w) => m.set(w, "b"));
    language.functions.forEach((w) => m.set(w, "f"));
    language.types.forEach((w) => m.set(w, "t"));
    language.keywords.forEach((w) => m.set(w, "k"));
    return m;
  }, [language]);

  // each keystroke tokenises only the lines it touched
  const [tokenise] = useState(highlighter);
  const index = useMemo(() => tokenise(lines, language, words), [tokenise, lines, language, words]);

  /* the canvas is sized to the text, so one scroller moves gutter, marks and text together */
  const cols = useMemo(() => lines.reduce((n, l) => Math.max(n, visualWidth(l, TAB)), 0), [lines]);

  // the surface draws with these, in the language the text is in now
  useLayoutEffect(() => {
    const s = surface.current;
    if (!s || s.language === language) return;
    s.language = language;
    s.tokens = (rows) => tokenise(rows, language, words).rows;
    s.draw();
  }, [language, tokenise, words]);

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

  /* the caret's place, whatever moved it */
  const track = useCallback(() => {
    const s = surface.current;
    if (!s) return;
    const at = s.sel.head;
    const before = s.text.slice(0, at).split("\n");
    const line = before.length;
    const col = before[line - 1].length + 1;
    setCaret((old) => (old.at === at && old.line === line && old.col === col ? old : { line, col, at }));
  }, []);

  // another text altogether — a draft, an upload, a template — starts at its top
  const mine = useRef(value);
  useLayoutEffect(() => {
    if (mine.current !== value && scroll.current) scroll.current.scrollTop = scroll.current.scrollLeft = 0;
    // the canvas has just been sized to the text, so there is room to bring the caret into
    else if (surface.current?.focused) surface.current.reveal();
    mine.current = value;
  }, [value]);

  /* --------------------------------------------------- completion & find */

  const completion = useCompletion({ language, target: surface, value, index });
  const find = useFind({ value, target: surface, caret: caret.at });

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

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    const mod = e.metaKey || e.ctrlKey;
    const used = () => {
      e.preventDefault();
      return true;
    };

    if (mod && e.key.toLowerCase() === "f") {
      completion.close();
      find.open();
      return used();
    }
    if (mod && e.key === "Enter") {
      completion.close();
      const go = e.shiftKey ? onSubmit : onRun;
      if (go) go();
      else surface.current?.say(`nothing to ${e.shiftKey ? "submit" : "run"} here`);
      return used();
    }
    if (mod && e.key.toLowerCase() === "s") {
      // the draft is already saved; don't offer the page
      if (!locked) surface.current?.say("saved as you type");
      return used();
    }

    if (!locked && completion.onKeyDown(e)) return true;
    if (e.key === "Escape") {
      if (find.isOpen) find.close();
      // Tab indents source. Blurring here lets the next Tab leave the editor.
      else surface.current?.root.blur();
      return used();
    }
    return false;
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
            the text and the caret together, so nothing can lag behind */}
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

              <EditorSurface
                surfaceRef={surface}
                make={(root, mark, hooks) => new CodeSurface(root, mark, hooks, language, (rows) => tokenise(rows, language, words).rows)}
                value={value}
                onChange={(text, how) => {
                  mine.current = text;
                  onChange(text);
                  if (how === "type" || how === "erase") completion.suggest();
                  else completion.close();
                  return text;
                }}
                hooks={{ drawn: track }}
                locked={locked}
                autoFocus={autoFocus}
                className="ed__text"
                aria-label={ariaLabel}
                aria-describedby={describedBy}
                aria-autocomplete="list"
                aria-controls={completion.menu ? completion.id : undefined}
                aria-activedescendant={completion.menu ? `${completion.id}-${completion.pick}` : undefined}
                autoCapitalize="off"
                onKey={onKey}
                onMouseDown={completion.close}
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
      // up to the last line and not to the code: a width rounded up would draw one more, through it
      width: (depth * TAB - 1) * cell.w, backgroundSize: `${TAB * cell.w}px 100%`,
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
