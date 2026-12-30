"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { Lap } from "./Lap";
import { tip, type Why } from "./Tip";
import { usePress } from "./usePress";

/** How far along a slide let go of counts as the whole way. */
const ENOUGH = 0.92;
/** One press of an arrow key. */
const STEP = 0.25;
/** The tick is seen before what it stands for happens. */
const TICK_MS = 260;

/**
 * A yes that takes a movement rather than a press, so that none is given by
 * accident. The handle is dragged the whole way and let go there; let go sooner, it
 * goes back. On a keyboard the arrows move it, and End takes it all the way.
 */
export function SlideToConfirm({ children, onConfirm, disabled, focus = false }: {
  /** what sliding does, after "slide to" */
  children: string;
  /** one that hands back a promise is shown to be under way until that settles */
  onConfirm: () => unknown;
  disabled?: Why;
  /** takes the focus as it appears, where it is what the panel is for */
  focus?: boolean;
}) {
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const [done, setDone] = useState(false);
  if (disabled && done) {
    setDone(false);
    setAt(0);
  }
  const grab = useRef<{ x: number; room: number } | null>(null);
  const handle = useRef<HTMLSpanElement>(null);
  const { press, working, shown } = usePress(onConfirm);
  const confirm = useRef(press);
  useEffect(() => {
    confirm.current = press;
  });

  useEffect(() => {
    if (focus) handle.current?.focus({ preventScroll: true });
  }, [focus]);

  // put away before the tick is over, it was not meant
  useEffect(() => {
    if (!done || disabled) return;
    const timer = setTimeout(() => confirm.current(), TICK_MS);
    return () => clearTimeout(timer);
  }, [done, disabled]);

  const settle = (to: number) => {
    setAt(to >= ENOUGH ? 1 : 0);
    if (to >= ENOUGH) setDone(true);
  };
  const down = (e: PointerEvent<HTMLSpanElement>) => {
    if (disabled || done || e.button !== 0) return;
    const el = e.currentTarget;
    el.setPointerCapture?.(e.pointerId);
    grab.current = { x: e.clientX, room: Math.max(1, el.closest(".slc")!.clientWidth - el.offsetWidth) };
    setHeld(true);
  };
  const along = (e: PointerEvent) => {
    const { x, room } = grab.current!;
    return Math.min(1, Math.max(0, (e.clientX - x) / room));
  };
  const drop = (to: number) => {
    grab.current = null;
    setHeld(false);
    settle(to);
  };
  const key = (e: KeyboardEvent) => {
    if (disabled || done) return;
    const to = { ArrowRight: at + STEP, ArrowUp: at + STEP, ArrowLeft: at - STEP, ArrowDown: at - STEP, Home: 0, End: 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    if (to >= 1) settle(1);
    else setAt(Math.max(0, to));
  };

  return (
    <div
      className="slc"
      data-held={held || undefined}
      data-done={done || undefined}
      data-off={disabled ? "" : undefined}
      aria-busy={working || undefined}
      style={{ "--at": at } as CSSProperties}
      {...tip(disabled)}
      /* Safari selects the page's text under a drag that leaves the track, even
         one begun on what cannot be selected. The focus a press gives goes with it. */
      onMouseDown={(e) => {
        e.preventDefault();
        if (!disabled) handle.current?.focus({ preventScroll: true });
      }}
    >
      <span className="slc__says mono" aria-hidden>slide to {children}</span>
      <span className="slc__run">
        <span
          ref={handle}
          className="slc__grip"
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={`slide to ${children}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(at * 100)}
          aria-disabled={Boolean(disabled)}
          onPointerDown={down}
          onPointerMove={(e) => grab.current && setAt(along(e))}
          onPointerUp={(e) => grab.current && drop(along(e))}
          onPointerCancel={() => grab.current && drop(0)}
          onKeyDown={key}
          onBlur={() => !done && !grab.current && setAt(0)}
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d={done ? "M3 8.5 6.5 12 13 4.5" : "M3.5 4 7.5 8l-4 4M8.5 4l4 4-4 4"} />
          </svg>
        </span>
      </span>
      {shown && <Lap />}
    </div>
  );
}
