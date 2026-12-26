"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Why a control cannot be used now, or nothing while it can. Every control
 * takes this as `disabled`, so none is greyed out without saying why.
 */
export type Why = string | false | null | undefined;

/**
 * What an element says while it is pointed at or has the focus, in place of the
 * browser's own `title`. `named` is for one whose label says the same already.
 */
export const tip = (text: Why, named = false) =>
  text ? { "data-tip": text, "aria-description": named ? undefined : text } : {};

/** a beat, so a pointer crossing a bar does not set off a row of them */
const WAIT_MS = 250;
/** having just read one, the next is there at once */
const WARM_MS = 400;
/** a finger does not hover: a tap on what cannot be used says why, for this long */
const TAP_MS = 3500;
/** between a tip and its control, and between a tip and the window's edge */
const AIR = 8;

/** something taller than this is pointed at somewhere in it, and its tip stands by the pointer */
const TALL = 90;
/** clear of the pointer itself */
const BELOW = 18;

type Point = { x: number; y: number };
type Shown = { of: Element; text: string; at: Point | null; on: boolean };

const said = (of: Element | null) => of?.getAttribute("data-tip") ?? "";
const holder = (e: Event) => (e.target instanceof Element ? e.target.closest("[data-tip]") : null);

/** Shows every `tip`; the layout holds the only one. It floats over the page, so nothing cuts it short. */
export function Tips() {
  const [shown, setShown] = useState<Shown | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    /* what is pointed at, and what it said: a press puts its tip away until either is another */
    let of: Element | null = null;
    let text = "";
    let point: Point = { x: 0, y: 0 };
    let up = false;
    let last = 0;
    // the focus is a keyboard's only if a key moved it: a click into a field is not asking
    let keys = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const show = (el: Element, at: Point | null) => {
      clearTimeout(timer);
      if (!el.isConnected || !said(el)) return;
      up = true;
      setShown({ of: el, text: said(el), at, on: true });
    };
    const hide = () => {
      clearTimeout(timer);
      if (!up) return;
      up = false;
      last = Date.now();
      setShown((s) => s && { ...s, on: false });
    };
    const forget = () => {
      of = null;
      text = "";
      hide();
    };

    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      point = { x: e.clientX, y: e.clientY };
      const next = holder(e);
      const says = said(next);
      if (next === of && says === text) return;
      hide();
      of = next;
      text = says;
      if (!next || !says) return;
      if (Date.now() - last < WARM_MS) show(next, point);
      else timer = setTimeout(() => show(next, point), WAIT_MS);
    };
    const press = (e: PointerEvent) => {
      keys = false;
      hide();
      of = holder(e);
      text = said(of);
      const el = e.pointerType === "touch" ? of : null;
      // a field has a tip only while it cannot be typed in
      if (!el?.matches(":disabled, :has(:disabled), [data-locked], input, textarea")) return;
      show(el, null);
      timer = setTimeout(hide, TAP_MS);
    };
    const key = () => {
      keys = true;
      hide();
    };
    const focus = (e: FocusEvent) => {
      const el = holder(e);
      if (el && keys) show(el, null);
    };

    const page = document.documentElement;
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("keydown", key, true);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", hide);
    document.addEventListener("scroll", forget, { capture: true, passive: true });
    page.addEventListener("pointerleave", forget);
    window.addEventListener("resize", forget);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("scroll", forget, true);
      page.removeEventListener("pointerleave", forget);
      window.removeEventListener("resize", forget);
    };
  }, []);

  /* what it says can change while it is being read, as a run ends */
  const of = shown?.on ? shown.of : null;
  useEffect(() => {
    if (!of) return;
    const watch = new MutationObserver(() =>
      setShown((s) => s && { ...s, text: said(of) || s.text, on: s.on && !!said(of) }));
    watch.observe(of, { attributeFilter: ["data-tip"] });
    return () => watch.disconnect();
  }, [of]);

  /* under its control and centred on it, or on the pointer where the control is wide; above it if there is no room */
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !shown?.on) return;
    const r = shown.of.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const centre = shown.at && r.width > w ? shown.at.x : r.left + r.width / 2;
    const tall = shown.at && r.height > TALL;
    const top = tall ? shown.at!.y - AIR : r.top;
    const bottom = tall ? shown.at!.y + BELOW - AIR : r.bottom;
    const above = bottom + AIR + h > window.innerHeight && top - AIR - h > 0;
    el.style.left = `${Math.max(AIR, Math.min(centre - w / 2, document.documentElement.clientWidth - w - AIR))}px`;
    el.style.top = `${above ? top - AIR - h : bottom + AIR}px`;
    el.dataset.side = above ? "above" : "below";
  }, [shown]);

  return (
    <div className="tip" ref={box} data-on={shown?.on || undefined} aria-hidden>
      {shown?.text}
    </div>
  );
}
