"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import type { Language } from "@/lib/content";
import { completions, vocabulary, type Choice, type Suggestions } from "@/lib/completion";
import type { highlight } from "@/lib/editor";
import type { Surface } from "@/lib/surface/surface";
import { lineStart } from "@/lib/surface/text";

export function useCompletion({ language, value, index, target }: {
  language: Language;
  value: string;
  index: ReturnType<typeof highlight>;
  target: RefObject<Surface | null>;
}) {
  const id = useId();
  const [request, setRequest] = useState<{ pos: number; explicit: boolean; text: string } | null>(null);
  const [pick, setPick] = useState(0);
  const words = useMemo(() => vocabulary(language), [language]);
  const menu = useMemo(() => request?.text === value
    ? completions(value, request.pos, request.explicit, language, index, words)
    : null, [value, request, language, index, words]);

  function close() { setRequest(null); }

  function suggest(explicit = false) {
    const s = target.current;
    if (!s?.collapsed) return close();
    setRequest({ pos: s.sel.head, text: s.text, explicit });
    setPick(0);
  }

  function accept(item: Choice) {
    const s = target.current;
    if (!menu || !s?.collapsed || s.sel.head !== menu.pos || s.text !== value) return close();
    const { start, end } = menu;
    const pad = value.slice(lineStart(value, start), start).match(/^[ \t]*/)?.[0] ?? "";
    const hasCall = item.insert.startsWith(item.label + "(") && value[end] === "(";
    const body = hasCall ? item.label : item.insert.replaceAll("\n", "\n" + pad);
    const hole = body.indexOf("$");
    const text = body.replace("$", "");
    const caret = start + (hole < 0 ? text.length : hole) + Number(hasCall);
    s.edit({ from: start, to: end, text, select: [caret, caret] });
    close();
  }

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if ((e.ctrlKey || e.metaKey) && (e.code === "Space" || e.key === " ")) {
      e.preventDefault();
      suggest(true);
      return true;
    }
    if (!menu) return false;
    const n = menu.items.length;
    if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) {
      close();
      return false;
    }
    switch (e.key) {
      case "ArrowDown": setPick(i => (i + 1) % n); break;
      case "ArrowUp": setPick(i => (i + n - 1) % n); break;
      case "PageDown": setPick(i => Math.min(n - 1, i + 5)); break;
      case "PageUp": setPick(i => Math.max(0, i - 5)); break;
      case "Enter":
      case "Tab": accept(menu.items[pick]); break;
      case "Escape": close(); break;
      default:
        if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) close();
        return false;
    }
    e.preventDefault();
    return true;
  }

  return { id, menu, pick, suggest, accept, close, onKeyDown };
}

/** Anchor to the visible text, without growing the editor's horizontal scroll range. */
export function CompletionMenu({ id, menu, pick, scroller, x, y, lineHeight, onAccept }: {
  id: string;
  menu: Suggestions;
  pick: number;
  scroller: RefObject<HTMLDivElement | null>;
  x: number;
  y: number;
  lineHeight: number;
  onAccept: (item: Choice) => void;
}) {
  const box = useRef<HTMLUListElement>(null);

  useLayoutEffect(() => {
    const el = box.current;
    const sc = scroller.current;
    if (!el || !sc) return;
    const place = () => {
      const top = y - sc.scrollTop;
      const bottom = top + lineHeight;
      const room = sc.clientHeight - bottom;
      const above = room < Math.min(240, menu.items.length * 30) && top > room;
      el.hidden = top > sc.clientHeight || bottom < 0;
      el.style.maxHeight = Math.max(0, (above ? top : room) - 2) + "px";
      el.style.top = (above ? top : bottom) + "px";
      el.style.transform = above ? "translateY(-100%)" : "";
      el.style.left = Math.max(0, Math.min(sc.clientWidth - el.offsetWidth, x - sc.scrollLeft)) + "px";
    };
    place();
    sc.addEventListener("scroll", place, { passive: true });
    const observer = new ResizeObserver(place);
    observer.observe(sc);
    return () => {
      sc.removeEventListener("scroll", place);
      observer.disconnect();
    };
  }, [x, y, lineHeight, menu, scroller]);

  useLayoutEffect(() => {
    const el = box.current;
    const row = el?.children[pick] as HTMLElement | undefined;
    if (!el || !row) return;
    if (row.offsetTop < el.scrollTop) el.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > el.scrollTop + el.clientHeight) {
      el.scrollTop = row.offsetTop + row.offsetHeight - el.clientHeight;
    }
  }, [pick, menu]);

  return (
    <ul id={id} ref={box} className="ed__ac" role="listbox" aria-label="Completions">
      {menu.items.map((item, i) => {
        const length = item.label.toLowerCase().startsWith(menu.prefix.toLowerCase()) ? menu.prefix.length : 0;
        return (
          <li key={item.label} id={`${id}-${i}`} role="option" aria-selected={i === pick} data-on={i === pick}
            onMouseDown={e => e.preventDefault()} onClick={() => onAccept(item)}>
            <span className="ed__ac-kind" aria-hidden>
              {item.kind === "snippet" ? "{}" : item.kind === "function" || item.kind === "member" ? "ƒ" : item.kind[0]}
            </span>
            <span className="ed__ac-l"><strong>{item.label.slice(0, length)}</strong>{item.label.slice(length)}</span>
            <span className="ed__ac-d">{item.detail}</span>
          </li>
        );
      })}
    </ul>
  );
}
