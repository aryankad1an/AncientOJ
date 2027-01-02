"use client";

import { useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type RefObject } from "react";
import { cx } from "@/lib/cx";
import type { Hooks, Surface } from "@/lib/surface/surface";

/**
 * An editing surface on the page: what every editor on the site is typed in.
 * `make` says which kind it is, a Markdown one or a code one, and `surfaceRef` is
 * where the editor round it finds it. React draws the box; what is in the box
 * is the surface's own. A key that does nothing where it is pressed gives the caret a
 * small squeeze, and tells a screen reader why.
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
  name,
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
  /** what the text is, told apart from every other: undo then goes on where it was when this has been off the page */
  name?: string;
  /** has a key before the surface does; true when it was used */
  onKey?: (e: KeyboardEvent<HTMLElement>) => boolean;
} & Omit<ComponentProps<"div">, "onChange">) {
  const root = useRef<HTMLDivElement>(null);
  const caret = useRef<HTMLSpanElement>(null);
  /** the value as this last had or gave it, so what it said itself is not read back as news */
  const known = useRef(value);
  /** the text the server sends, so the box has its size and words before the script draws it */
  const [first] = useState(value);

  /** why the key just pressed did nothing, for a screen reader; the caret shows that it did */
  const [why, setWhy] = useState("");

  const latest = useRef({ onChange, hooks, name });
  useLayoutEffect(() => {
    latest.current = { onChange, hooks, name };
  });

  // the surface lives as long as the box does
  useLayoutEffect(() => {
    const s = make(root.current!, caret.current!, {
      changed: (text, how) => (known.current = latest.current.onChange(text, how)),
      drawn: () => {
        setWhy("");
        latest.current.hooks?.drawn?.();
      },
      blocked: setWhy,
      paste: (data) => latest.current.hooks?.paste?.(data) ?? false,
    });
    surfaceRef.current = s;
    s.lock(locked);
    if (name) s.resume(name, known.current);
    else s.load(known.current);
    // a remount can leave the box focused, and focus() then fires no focusin
    if (autoFocus || document.activeElement === root.current) s.focus();
    return () => {
      const { name } = latest.current;
      if (name) s.keep(name, known.current);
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
      <span className="sr-only" aria-live="polite">{why}</span>
    </div>
  );
}
