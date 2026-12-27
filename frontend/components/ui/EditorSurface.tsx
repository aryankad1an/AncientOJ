"use client";

import { useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type RefObject } from "react";
import { cx } from "@/lib/cx";
import type { Hooks, Surface } from "@/lib/surface/surface";

/** The air between a line's last word and what is said after it. */
const GAP = 12;
/** What the caret takes up after that, with its own air. */
const BAR = 5;
/** How long that is there to read, and how long the caret takes to go back (`--t-3`), in ms. */
const STAYS = 2400;
const GLIDE = 320;

/**
 * An editing surface on the page: what every editor on the site is typed in.
 * `make` says which kind it is, a Markdown one or a code one, and `surfaceRef` is
 * where the editor round it finds it. React draws the box; what is in the box
 * is the surface's own. A key that does nothing where it is pressed says why: the
 * caret runs on past the line, leaves a few quiet words, and comes back over them.
 */
export function EditorSurface<S extends Surface>({
  make,
  surfaceRef,
  value,
  onChange,
  hooks,
  locked = "",
  autoFocus = false,
  keep = false,
  className,
  onKey,
  ...rest
}: {
  /** builds the surface; asked once */
  make: (root: HTMLElement, caret: HTMLElement, hooks: Hooks) => S;
  surfaceRef: RefObject<S | null>;
  value: string;
  /** the text as it is to be kept, which may be tidied from what is on the page */
  onChange: (text: string, how: Parameters<Hooks["changed"]>[1]) => string;
  hooks?: Omit<Hooks, "changed">;
  /** why it cannot be written in, where it cannot */
  locked?: string;
  autoFocus?: boolean;
  /** a value from outside is a step undo can take back, rather than another text */
  keep?: boolean;
  /** has a key before the surface does; true when it was used */
  onKey?: (e: KeyboardEvent<HTMLElement>) => boolean;
} & Omit<ComponentProps<"div">, "onChange">) {
  const root = useRef<HTMLDivElement>(null);
  const caret = useRef<HTMLSpanElement>(null);
  /** the value as this last had or gave it, so what it said itself is not read back as news */
  const known = useRef(value);
  /** the text the server sends, so the box has its size and words before the script draws it */
  const [first] = useState(value);

  /** why the key just pressed did nothing, a new one each press; it goes with the next thing drawn, or in a while */
  const [why, setWhy] = useState({ text: "", on: false });
  const told = useRef("");
  const note = useRef<HTMLSpanElement>(null);
  const hush = () => setWhy((w) => (w.on ? { ...w, on: false } : w));
  useLayoutEffect(() => {
    const [s, el] = [surfaceRef.current, note.current!];
    const box = el.parentElement!;
    if (!why.on || !s) {
      delete box.dataset.told;
      return;
    }
    // the same key again keeps what is said where it is
    if (!box.dataset.told || told.current !== why.text) {
      delete box.dataset.told;
      told.current = why.text;
      const from = s.caretBox();
      const { left: end, top, bottom, edge } = s.endBox();
      const within = box.getBoundingClientRect();
      // after the line's words, or over the last of them where there is no room
      el.removeAttribute("data-over");
      const room = () => el.getBoundingClientRect().width + BAR;
      const over = end + GAP + room() > edge;
      el.toggleAttribute("data-over", over);
      const wide = room();
      const left = over ? Math.max(within.left, edge - wide) : end + GAP;
      el.toggleAttribute("data-caret", caret.current!.hasAttribute("data-on"));
      const px = { left: left - within.left, top: top - within.top, "--h": bottom - top, "--at": from.left - left, "--dx": from.left - left - wide + 1, "--dy": from.top - top };
      for (const [k, v] of Object.entries(px)) el.style.setProperty(k, `${v}px`);
      // laid out as it sets off, so it has somewhere to move from
      void el.offsetWidth;
    }
    box.dataset.told = "out";
    const back = setTimeout(() => (box.dataset.told = "back"), STAYS);
    const gone = setTimeout(() => {
      hush();
      s.paint();
    }, STAYS + GLIDE);
    return () => [back, gone].forEach(clearTimeout);
  }, [surfaceRef, why]);

  const latest = useRef({ onChange, hooks });
  useLayoutEffect(() => {
    latest.current = { onChange, hooks };
  });

  // the surface lives as long as the box does
  useLayoutEffect(() => {
    const s = make(root.current!, caret.current!, {
      changed: (text, how) => (known.current = latest.current.onChange(text, how)),
      drawn: () => {
        hush();
        latest.current.hooks?.drawn?.();
      },
      blocked: (text) => setWhy({ text, on: true }),
      paste: (data) => latest.current.hooks?.paste?.(data) ?? false,
    });
    surfaceRef.current = s;
    s.lock(locked);
    s.load(known.current);
    if (autoFocus) s.focus();
    return () => {
      s.destroy();
      surfaceRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const s = surfaceRef.current;
    if (!s) return;
    s.lock(locked);
    if (value !== known.current) {
      known.current = value;
      s.load(value, keep);
    }
  }, [surfaceRef, value, locked, keep]);

  return (
    <div className="sf">
      <div
        {...rest}
        ref={root}
        className={cx("sf__text", className)}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-readonly={!!locked || undefined}
        // what is typed is the writer's: the system's autocorrect would make a lone "i" an "I".
        // Its spelling and grammar marks come as one, and on a Mac they lift words off the
        // page to mark them, and leave them hanging where a line has just moved
        autoCorrect="off"
        spellCheck={false}
        onKeyDown={(e) => {
          const s = surfaceRef.current;
          // a control standing among the rows has its own keys
          if (!s || s.busy(e.nativeEvent) || (e.target as Element).closest("[contenteditable=false]")) return;
          if (!onKey?.(e)) s.key(e.nativeEvent);
        }}
      >
        {first}
      </div>
      <span ref={caret} className="sf__caret" aria-hidden />
      <span ref={note} className="sf__why">
        <span className="mono plain" aria-live="polite">{why.text}</span>
        <i aria-hidden />
      </span>
    </div>
  );
}
