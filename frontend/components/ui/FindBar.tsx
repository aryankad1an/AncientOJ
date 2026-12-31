"use client";

import { useMemo, useRef, useState, type RefObject } from "react";
import { findMatches, matchNear, type FindOptions } from "@/lib/editor";
import type { Surface } from "@/lib/surface/surface";
import { Chevron } from "./Glyph";
import { useReadOnly } from "./ReadOnly";
import { tip } from "./Tip";

const NO_OPTIONS: FindOptions = { caseSensitive: false, wholeWord: false, regex: false };

/** All of find and replace except the markup. The editor says where the text is and how to reveal an offset. */
export function useFind({
  value,
  target,
  caret,
}: {
  value: string;
  /** what is being searched */
  target: RefObject<Surface | null>;
  /** caret offset, used to start a new search near where you are */
  caret: number;
}) {
  const queryRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState({
    open: false,
    replacing: false,
    query: "",
    replacement: "",
  });
  const [options, setOptions] = useState<FindOptions>(NO_OPTIONS);
  const [current, setCurrent] = useState(0);

  /* live values kept beside the state: two presses in one tick would otherwise lose one */
  const optionsNow = useRef(options);
  const currentNow = useRef(0);

  const goTo = (i: number) => {
    currentNow.current = i;
    setCurrent(i);
  };

  const { matches, error } = useMemo(
    (): ReturnType<typeof findMatches> => (state.open ? findMatches(value, state.query, options) : { matches: [], error: null }),
    [state.open, state.query, value, options],
  );
  const index = matches.length === 0 ? 0 : Math.min(current, matches.length - 1);

  const step = (by: number) => {
    if (matches.length === 0) return;
    const from = Math.min(currentNow.current, matches.length - 1);
    const next = (from + by + matches.length) % matches.length;
    goTo(next);
    target.current?.select(matches[next].from, matches[next].to);
    target.current?.reveal();
  };

  /** A new search starts from the match nearest the caret. */
  const startNear = (query: string, o: FindOptions) => goTo(Math.max(matchNear(findMatches(value, query, o).matches, caret), 0));

  const open = () => {
    const el = target.current;
    const picked = el ? el.text.slice(el.from, el.to) : "";
    setState((f) => {
      const query = picked && !picked.includes("\n") ? picked : f.query;
      startNear(query, optionsNow.current);
      return { ...f, open: true, query };
    });
    // the field mounts this tick; select its contents so typing replaces them
    requestAnimationFrame(() => {
      queryRef.current?.focus();
      queryRef.current?.select();
    });
  };

  const close = () => {
    setState((f) => ({ ...f, open: false }));
    target.current?.focus();
  };

  const replaceOne = () => {
    const el = target.current;
    if (!el || matches.length === 0) return;
    const m = matches[index];
    const end = m.from + state.replacement.length;
    el.edit({ from: m.from, to: m.to, text: state.replacement, select: [end, end] });
    // the list is rebuilt from the new text; stay on the same ordinal
    goTo(index);
    queryRef.current?.focus();
  };

  const replaceAll = () => {
    const el = target.current;
    if (!el || matches.length === 0) return;
    let out = "";
    let i = 0;
    for (const m of matches) {
      out += el.text.slice(i, m.from) + state.replacement;
      i = m.to;
    }
    out += el.text.slice(i);
    // one change, so the whole replacement is a single undo
    el.edit({ from: 0, to: el.text.length, text: out, select: [out.length, out.length] });
    goTo(0);
    queryRef.current?.focus();
  };

  /** Everything `FindBar` needs, ready to spread. */
  const bar = {
    queryRef,
    query: state.query,
    onQuery: (query: string) => {
      setState((f) => ({ ...f, query }));
      startNear(query, optionsNow.current);
    },
    replacement: state.replacement,
    onReplacement: (replacement: string) => setState((f) => ({ ...f, replacement })),
    replacing: state.replacing,
    onReplacing: (replacing: boolean) => setState((f) => ({ ...f, replacing })),
    options,
    onOption: (o: Partial<FindOptions>) => {
      const next = { ...optionsNow.current, ...o };
      optionsNow.current = next;
      setOptions(next);
      startNear(state.query, next);
    },
    count: matches.length,
    index,
    error,
    onNext: () => step(1),
    onPrev: () => step(-1),
    onReplaceOne: replaceOne,
    onReplaceAll: replaceAll,
    onClose: close,
  };

  /** Keys handled while focus is inside the bar. */
  const onKeyDown = (e: React.KeyboardEvent) => {
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Enter") {
      e.preventDefault();
      step(e.shiftKey ? -1 : 1);
    } else if (mod && e.key.toLowerCase() === "f") {
      e.preventDefault();
      queryRef.current?.select();
    }
  };

  return { isOpen: state.open, matches, index, open, close, bar, onKeyDown };
}

const OPTIONS: { key: keyof FindOptions; face: string; name: string }[] = [
  { key: "caseSensitive", face: "Aa", name: "Match case" },
  { key: "wholeWord", face: "ab", name: "Whole word" },
  { key: "regex", face: ".*", name: "Regular expression" },
];

/** Find and replace, as a strip above the code rather than a panel over it. */
export function FindBar({
  queryRef,
  query,
  onQuery,
  replacement,
  onReplacement,
  replacing,
  onReplacing,
  options,
  onOption,
  count,
  index,
  error,
  onNext,
  onPrev,
  onReplaceOne,
  onReplaceAll,
  onClose,
}: ReturnType<typeof useFind>["bar"]) {
  const tally = error
    ? "bad pattern"
    : query === ""
      ? ""
      : count === 0
        ? "no matches"
        : `${index + 1} / ${count}`;

  const locked = useReadOnly();
  /** why there is nothing to go to or replace */
  const none = count === 0 && (!query ? "type what to find first" : error ? "the expression is not valid" : "nothing matches");

  return (
    <div className="find" role="search">
      <div className="find__row">
        <button
          type="button"
          className="find__more"
          aria-expanded={replacing}
          aria-label={replacing ? "Hide replace" : "Show replace"}
          {...tip(replacing ? "Hide replace" : "Show replace", true)}
          onClick={() => onReplacing(!replacing)}
        >
          <Chevron />
        </button>

        <input
          ref={queryRef}
          className="find__in mono"
          value={query}
          placeholder="find"
          aria-label="Find"
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => onQuery(e.target.value)}
        />

        <span className="find__tally mono dim" data-bad={Boolean(error) || undefined}>
          {tally}
        </span>

        <div className="seg find__opts">
          {OPTIONS.map(({ key, face, name }) => (
            <button key={key} type="button" data-on={options[key]} aria-pressed={options[key]} {...tip(name)} onClick={() => onOption({ [key]: !options[key] })}>
              {face}
            </button>
          ))}
        </div>

        <div className="seg">
          <button type="button" onClick={onPrev} disabled={Boolean(none)} {...tip(none || "Previous (⇧↵)")}>
            prev
          </button>
          <button type="button" onClick={onNext} disabled={Boolean(none)} {...tip(none || "Next (↵)")}>
            next
          </button>
        </div>

        <button type="button" className="find__x" onClick={onClose} aria-label="Close find" {...tip("Close (esc)")}>
          ✕
        </button>
      </div>

      {replacing && (
        <div className="find__row">
          <span className="find__more" aria-hidden />
          <input
            className="find__in mono"
            value={replacement}
            placeholder="replace with"
            aria-label="Replace with"
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => onReplacement(e.target.value)}
          />
          <span className="find__tally" />
          <div className="seg">
            <button type="button" onClick={onReplaceOne} disabled={Boolean(locked || none)} {...tip(locked || none)}>
              replace
            </button>
            <button type="button" onClick={onReplaceAll} disabled={Boolean(locked || none)} {...tip(locked || none)}>
              all
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
