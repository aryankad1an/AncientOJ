"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { CompletionMenu, useCompletion } from "./Completions";
import { FindBar, useFind } from "./FindBar";
import type { Language } from "@/lib/content";
import {
  bracketAt,
  highlight,
  lineOf,
  lineStarts,
  scanBrackets,
  spanRows,
  visualWidth,
} from "@/lib/editor";
import { handleEditingKey } from "@/lib/textarea";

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
}: {
  value: string;
  onChange: (v: string) => void;
  language: Language;
  /** Cmd/Ctrl+Enter */
  onRun?: () => void;
  /** Cmd/Ctrl+Shift+Enter */
  onSubmit?: () => void;
  ariaLabel?: string;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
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
    language.types.forEach((w) => m.set(w, "t"));
    language.keywords.forEach((w) => m.set(w, "k"));
    return m;
  }, [language]);

  const marked = useMemo(() => highlight(value, language, words), [value, language, words]);

  /* the canvas is sized to the text, so one scroller moves gutter, marks and textarea together */
  const cols = useMemo(() => lines.reduce((n, l) => Math.max(n, visualWidth(l, TAB)), 0), [lines]);

  const brackets = useMemo(() => scanBrackets(value, language), [value, language]);
  const pair = useMemo(() => bracketAt(caret.at, brackets), [caret.at, brackets]);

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
     then; this says it in every browser. Sideways is left to the CSS. */
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // a pinch, or sideways
      if (canScrollInside(e.target, el, e.deltaY)) return;
      const end = el.scrollHeight - el.clientHeight;
      if ((e.deltaY < 0 && el.scrollTop <= 0) || (e.deltaY > 0 && el.scrollTop >= end - 1)) {
        e.preventDefault();
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  /* ------------------------------------------------------------ movement */

  const track = useCallback(() => {
    const el = ta.current;
    if (!el) return;
    const pos = el.selectionStart;
    const before = el.value.slice(0, pos);
    const nl = before.lastIndexOf("\n");
    setCaret({ line: before.split("\n").length, col: before.length - nl, at: pos });
  }, []);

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
      const left = PAD.x + col * cell.w;
      if (left - GUTTER < sc.scrollLeft) {
        sc.scrollLeft = Math.max(left - GUTTER - 4 * cell.w, 0);
      } else if (left + cell.w > sc.scrollLeft + sc.clientWidth) {
        sc.scrollLeft = left + cell.w - sc.clientWidth + 4 * cell.w;
      }
    },
    [starts, cell],
  );

  /* --------------------------------------------------- completion & find */

  const completion = useCompletion({
    language,
    target: ta,
    scroller: scroll,
    cell,
    padding: PAD,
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

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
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

    if (completion.onKeyDown(e)) return;

    if (e.key === "Escape" && find.isOpen) {
      e.preventDefault();
      return find.close();
    }

    handleEditingKey(e, e.currentTarget, language.indent);
  };

  const bytes = useMemo(() => new TextEncoder().encode(value).length, [value]);

  return (
    <div className="ed">
      <span className="ed__rule" ref={rule} aria-hidden>
        {"M".repeat(40)}
      </span>

      {find.isOpen && (
        <div onKeyDown={find.onKeyDown}>
          <FindBar {...find.bar} />
        </div>
      )}

      <div className="ed__body">
        {/* one scroller for everything: the browser moves the gutter, the marks,
            the highlighting and the caret together, so nothing can lag behind */}
        <div className="ed__scroll" ref={scroll}>
          <div className="ed__rows">
            <div className="ed__gut" aria-hidden>
              {lines.map((_, i) => (
                <span key={i} data-on={i + 1 === caret.line || undefined}>
                  {i + 1}
                </span>
              ))}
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
                {decos.map((d) => (
                  <span
                    key={d.key}
                    className="ed__d"
                    data-kind={d.kind}
                    style={{
                      top: PAD.y + d.line * cell.h,
                      left: PAD.x + d.col * cell.w,
                      width: Math.max(d.len, 1) * cell.w,
                      height: cell.h,
                    }}
                  />
                ))}
              </div>

              <pre className="ed__hl" aria-hidden>
                <code dangerouslySetInnerHTML={{ __html: marked }} />
              </pre>

              <textarea
                ref={ta}
                className="ed__ta"
                value={value}
                aria-label={ariaLabel}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                wrap="off"
                onChange={(e) => {
                  onChange(e.target.value);
                  track();
                  // the textarea is already current here; `suggest` reads the
                  // DOM, not React state, so there is nothing to wait for
                  completion.suggest();
                  revealAt(e.target.selectionStart);
                }}
                onKeyDown={onKeyDown}
                onKeyUp={(e) => {
                  track();
                  revealAt(e.currentTarget.selectionStart);
                }}
                onSelect={track}
                onClick={() => {
                  track();
                  completion.close();
                }}
                onBlur={completion.close}
              />

              {completion.menu && (
                <CompletionMenu
                  menu={completion.menu}
                  pick={completion.pick}
                  cell={cell}
                  padding={PAD}
                  onAccept={completion.accept}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="ed__foot mono dim">
        <span>{language.label}</span>
        <span>
          ln {caret.line} · col {caret.col}
        </span>
        <span>
          {lines.length} lines · {bytes} B
        </span>
      </div>
    </div>
  );
}

/** Something between the pointer and the editor's scroller that can still move that way, such as the completion list. */
function canScrollInside(target: EventTarget | null, scroller: HTMLElement, dy: number) {
  for (let n = target instanceof Element ? target : null; n && n !== scroller; n = n.parentElement) {
    if (n.scrollHeight <= n.clientHeight || !/(auto|scroll)/.test(getComputedStyle(n).overflowY)) continue;
    if (dy < 0 ? n.scrollTop > 0 : n.scrollTop < n.scrollHeight - n.clientHeight - 1) return true;
  }
  return false;
}
