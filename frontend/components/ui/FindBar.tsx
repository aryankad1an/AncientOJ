"use client";

import { useCallback, useMemo, useRef, useState, type RefObject } from "react";
import { findMatches, matchNear, type FindOptions, type Match } from "@/lib/editor";
import { write } from "@/lib/textarea";
import { useReadOnly } from "./ReadOnly";
import { tip } from "./Tip";

const NO_OPTIONS: FindOptions = { caseSensitive: false, wholeWord: false, regex: false };

/** All of find and replace except the markup. The editor says where the text is and how to reveal an offset. */
export function useFind({
  value,
  target,
  caret,
  reveal,
}: {
  value: string;
  /** the textarea being searched */
  target: RefObject<HTMLTextAreaElement | null>;
  /** caret offset, used to start a new search near where you are */
  caret: number;
  reveal: (offset: number) => void;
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

  const setCurrentBoth = useCallback((i: number) => {
    currentNow.current = i;
    setCurrent(i);
  }, []);

  const search = useMemo(
    () => (state.open ? findMatches(value, state.query, options) : { matches: [], error: null }),
    [state.open, state.query, value, options],
  );

  const matches: Match[] = search.matches;
  const index = matches.length === 0 ? 0 : Math.min(current, matches.length - 1);

  const select = useCallback(
    (m: Match) => {
      target.current?.setSelectionRange(m.from, m.to);
      reveal(m.from);
    },
    [target, reveal],
  );

  const step = useCallback(
    (by: number) => {
      if (matches.length === 0) return;
      const from = Math.min(currentNow.current, matches.length - 1);
      const next = (from + by + matches.length) % matches.length;
      setCurrentBoth(next);
      select(matches[next]);
    },
    [matches, select, setCurrentBoth],
  );

  /** A new search starts from the match nearest the caret. */
  const startNear = useCallback(
    (query: string, o: FindOptions) => {
      const found = findMatches(value, query, o).matches;
      setCurrentBoth(Math.max(matchNear(found, caret), 0));
    },
    [value, caret, setCurrentBoth],
  );

  const open = useCallback(() => {
    const el = target.current;
    const picked =
      el && el.selectionStart !== el.selectionEnd
        ? el.value.slice(el.selectionStart, el.selectionEnd)
        : "";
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
  }, [target, startNear]);

  const close = useCallback(() => {
    setState((f) => ({ ...f, open: false }));
    target.current?.focus();
  }, [target]);

  const replaceOne = useCallback(() => {
    const el = target.current;
    if (!el || matches.length === 0) return;
    const m = matches[index];
    write(el, m.from, m.to, state.replacement);
    // the list is rebuilt from the new text; stay on the same ordinal
    setCurrentBoth(index);
    queryRef.current?.focus();
  }, [target, matches, index, state.replacement, setCurrentBoth]);

  const replaceAll = useCallback(() => {
    const el = target.current;
    if (!el || matches.length === 0) return;
    let out = "";
    let i = 0;
    for (const m of matches) {
      out += el.value.slice(i, m.from) + state.replacement;
      i = m.to;
    }
    out += el.value.slice(i);
    // one write, so the whole replacement is a single undo
    write(el, 0, el.value.length, out);
    setCurrentBoth(0);
    queryRef.current?.focus();
  }, [target, matches, state.replacement, setCurrentBoth]);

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
    error: search.error,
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
}: {
  queryRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQuery: (v: string) => void;
  replacement: string;
  onReplacement: (v: string) => void;
  replacing: boolean;
  onReplacing: (v: boolean) => void;
  options: FindOptions;
  onOption: (o: Partial<FindOptions>) => void;
  count: number;
  index: number;
  error: string | null;
  onNext: () => void;
  onPrev: () => void;
  onReplaceOne: () => void;
  onReplaceAll: () => void;
  onClose: () => void;
}) {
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
          <svg viewBox="0 0 12 12" aria-hidden>
            <path d="M3 4.5 L6 7.5 L9 4.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
          </svg>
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
          <button
            type="button"
            data-on={options.caseSensitive}
            {...tip("Match case")}
            aria-pressed={options.caseSensitive}
            onClick={() => onOption({ caseSensitive: !options.caseSensitive })}
          >
            Aa
          </button>
          <button
            type="button"
            data-on={options.wholeWord}
            {...tip("Whole word")}
            aria-pressed={options.wholeWord}
            onClick={() => onOption({ wholeWord: !options.wholeWord })}
          >
            ab
          </button>
          <button
            type="button"
            data-on={options.regex}
            {...tip("Regular expression")}
            aria-pressed={options.regex}
            onClick={() => onOption({ regex: !options.regex })}
          >
            .*
          </button>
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
