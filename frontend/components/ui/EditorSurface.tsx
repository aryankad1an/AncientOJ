"use client";

import { useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type RefObject } from "react";
import { cx } from "@/lib/cx";
import type { Hooks, Surface } from "@/lib/surface/surface";

/** The air between a line's last word and what is said after it. */
const GAP = 14;

/**
 * An editing surface on the page: what every editor on the site is typed in.
 * `make` says which kind it is, a Markdown one or a code one, and `surfaceRef` is
 * where the editor round it finds it. React draws the box; what is in the box
 * is the surface's own. A key that does nothing where it is pressed says why, in
 * a few quiet words after the line.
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
  const note = useRef<HTMLSpanElement>(null);
  const hush = () => setWhy((w) => (w.on ? { ...w, on: false } : w));
  useLayoutEffect(() => {
    const [s, el] = [surfaceRef.current, note.current!];
    if (!why.on || !s) {
      // once faded it is out of the way, where text taken out since cannot leave it past the end
      const gone = setTimeout(() => Object.assign(el.style, { left: "0", top: "0" }), 400);
      return () => clearTimeout(gone);
    }
    el.removeAttribute("data-under");
    // after the line's words, where there is room for it, or else under their end
    const { left, top, bottom, edge } = s.endBox();
    const within = el.parentElement!.getBoundingClientRect();
    const fits = left + GAP + el.offsetWidth <= edge;
    el.toggleAttribute("data-under", !fits);
    el.style.left = `${(fits ? left + GAP : Math.max(within.left, edge - el.offsetWidth)) - within.left}px`;
    el.style.top = `${(fits ? (top + bottom) / 2 - el.offsetHeight / 2 : bottom - 2) - within.top}px`;
    const timer = setTimeout(hush, 2600);
    return () => clearTimeout(timer);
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
      <span ref={note} className="sf__why mono plain" aria-live="polite" data-on={why.on || undefined}>{why.text}</span>
    </div>
  );
}
