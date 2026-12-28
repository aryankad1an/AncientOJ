"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { Who } from "@/lib/api";
import { whoCouldBe } from "@/lib/mentions";
import { BarButton } from "./BarButton";
import { spot } from "./Spot";
import { tip } from "./Tip";

/** How long typing has to pause before anybody is asked for, as a mention waits. */
const PAUSE = 120;

/**
 * A list of members, grown one handle at a time: what is typed is looked up
 * the way a mention is, a suggestion is taken with Enter, a click or the add
 * button, and a chosen member is a chip that a click takes away.
 */
export function MemberPicker({
  value,
  onChange,
  leave = [],
  label,
  empty,
  most = Infinity,
  at: place,
}: {
  value: readonly string[];
  onChange: (next: string[]) => void;
  /** handles that are never offered, such as the owner's */
  leave?: readonly string[];
  /** what the field is, for assistive technology */
  label: string;
  /** what stands where the chips would when there are none */
  empty: string;
  /** how many there may be */
  most?: number;
  /** the place a tip knows the handle's box by */
  at?: string;
}) {
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<Who[]>([]);
  const [pick, setPick] = useState(0);
  const [open, setOpen] = useState(false);
  const [miss, setMiss] = useState<string | null>(null);
  const asked = useRef(0);
  const listId = useId();

  const prefix = typed.trim().replace(/^@/, "");
  // an @ alone is enough, as in a mention: the first few members are offered
  const looking = typed.trim() !== "";
  const taken = new Set([...value, ...leave].map((h) => h.toLowerCase()));
  const offered = looking ? found.filter((w) => !taken.has(w.handle.toLowerCase())) : [];
  const shown = open && offered.length > 0;
  const at = Math.min(pick, Math.max(offered.length - 1, 0));

  useEffect(() => {
    if (!looking) return;
    const n = ++asked.current;
    const t = setTimeout(async () => {
      const people = await whoCouldBe(prefix);
      // a later keystroke has asked since: this answer is out of date
      if (n === asked.current) setFound(people);
    }, PAUSE);
    return () => clearTimeout(t);
  }, [prefix, looking]);

  const add = (handle: string) => {
    onChange([...value, handle]);
    setTyped("");
    setFound([]);
    setMiss(null);
    setOpen(false);
  };

  /* the one highlighted, or a handle typed out in full, looked up first if
     the suggestions have not come yet */
  const take = async () => {
    if (value.length >= most) return setMiss(`${most} is the most there can be`);
    if (shown) return add(offered[at].handle);
    if (!prefix) return;
    const people = await whoCouldBe(prefix);
    const exact = people.find((w) => w.handle.toLowerCase() === prefix.toLowerCase());
    if (!exact) return setMiss(`no member goes by @${prefix}`);
    if (taken.has(exact.handle.toLowerCase())) return setMiss(`@${exact.handle} is credited already`);
    add(exact.handle);
  };

  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (shown && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      const n = offered.length;
      setPick((at + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
    } else if (e.key === "Enter") {
      void take();
    } else if (e.key === "Escape" && shown) {
      setOpen(false);
    } else return;
    e.preventDefault();
  };

  return (
    <div className="mpick">
      <ul className="mpick__chosen" aria-label={label}>
        {value.length === 0 && <li className="mono dim mpick__none">{empty}</li>}
        {value.map((h) => (
          <li key={h}>
            <button
              type="button"
              className="chip chip--sm mono"
              data-on="true"
              {...tip(`take @${h} off`)}
              aria-label={`remove @${h}`}
              onClick={() => onChange(value.filter((x) => x !== h))}
            >
              @{h} <span aria-hidden>×</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="mpick__find">
        <input
          className="frm__in frm__in--mono"
          {...spot(place)}
          value={typed}
          placeholder="@handle"
          aria-label={`add to ${label.toLowerCase()}`}
          role="combobox"
          aria-expanded={shown}
          aria-controls={listId}
          aria-autocomplete="list"
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          onChange={(e) => {
            setTyped(e.target.value);
            setPick(0);
            setMiss(null);
            setOpen(true);
          }}
          onKeyDown={key}
          onBlur={() => setOpen(false)}
          onFocus={() => setOpen(true)}
        />
        <BarButton onClick={() => void take()} disabled={!looking && "type a handle first"}>
          add
        </BarButton>

        {shown && (
          <ul className="ed__ac mpick__menu" id={listId} role="listbox" aria-label="Members">
            {offered.map((w, i) => (
              <li key={w.handle} role="option" aria-selected={i === at} data-on={i === at}>
                <button
                  type="button"
                  tabIndex={-1}
                  // the field keeps the focus, so typing can go on
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => (value.length >= most ? void take() : add(w.handle))}
                >
                  <span className="ed__ac-l">@{w.handle}</span>
                  <span className="ed__ac-d dim">{`${w.firstName} ${w.lastName}`.trim()}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {miss && <p className="mono frm__err" role="status">{miss}</p>}
    </div>
  );
}
