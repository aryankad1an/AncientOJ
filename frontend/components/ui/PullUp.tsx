"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { canScrollInside } from "@/lib/scroll";

/** how far past the end the wheel has to go to bring it out */
export const HARD = 220;
/** what still comes of the scroll that arrived at the end counts for this much of that */
const ARRIVING = 0.35;
/** a wheel this long at rest has let go */
export const REST_MS = 120;
/** a finger's way past the end that does the same */
const DRAG = 90;

/** Scrolling over code is reading it, whether or not it has more to show: it never pulls. */
const CODE = ".ed, .cpane__body";
const held = (at: EventTarget | null) =>
  (at instanceof Element && !!at.closest(CODE)) || canScrollInside(at, root(), 1);

const root = () => document.documentElement;
/** how far the page is from its end */
const left = () => root().scrollHeight - window.innerHeight - window.scrollY;
const atEnd = () => left() < 2;

/**
 * What lies under the end of every page, out of sight until the page is
 * scrolled hard past its end. Nothing moves until then; it slides out, and
 * stays until the page is scrolled back. A keyboard brings it up by going to a
 * link in it. The page makes room for it, so it covers nothing; a page with
 * something of its own at the foot of the window has it hidden (globals.css).
 */
export function PullUp({ className, children }: { className: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const drop = useRef(() => {});
  const path = usePathname();

  useEffect(() => {
    const el = box.current!;
    let up = false;
    let pulled = 0;
    let last = 0;
    /** when the wheel last pulled */
    let before = 0;
    /** when the wheel last moved something else, or began by doing so */
    let came = 0;

    /* its own height is the one being changed, so what is in it says how tall it is */
    const full = () => (el.firstElementChild as HTMLElement).offsetHeight;
    const open = () => {
      pulled = 0;
      // a page whose foot is taken does not show it
      if (!full()) return;
      up = true;
      el.style.height = `${full()}px`;
    };
    const close = () => {
      pulled = 0;
      up = false;
      el.style.height = "";
    };
    drop.current = close;

    /* a page that was at its end stays there as this makes it longer */
    const grown = new ResizeObserver(() => {
      const height = el.offsetHeight;
      if (up && height > last && left() - (height - last) < 2) window.scrollTo(0, root().scrollHeight);
      last = height;
    });
    grown.observe(el);

    const wheel = (e: WheelEvent) => {
      if (e.defaultPrevented || e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      if (e.deltaY < 0) return close();
      if (up) return;
      const now = performance.now();
      if (!atEnd() || held(e.target)) {
        came = now;
        return;
      }
      const arriving = now - came < REST_MS;
      if (arriving) came = now;
      if (now - before > REST_MS) pulled = 0;
      before = now;
      pulled += (e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * (arriving ? ARRIVING : 1);
      if (pulled >= HARD) open();
    };

    let from: number | null = null;
    const down = (e: TouchEvent) => {
      from = e.touches.length === 1 && atEnd() && !held(e.target) ? e.touches[0].clientY : null;
    };
    const lift = (e: TouchEvent) => {
      if (from === null) return;
      const way = from - e.changedTouches[0].clientY;
      if (way >= DRAG) open();
      else if (way < 0) close();
      from = null;
    };
    /* scrolled away from by the keys or the scrollbar */
    const scrolled = () => {
      if (up && left() > full()) close();
    };

    window.addEventListener("wheel", wheel, { passive: true });
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchend", lift, { passive: true });
    window.addEventListener("scroll", scrolled, { passive: true });
    el.addEventListener("focusin", open);
    return () => {
      grown.disconnect();
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchend", lift);
      window.removeEventListener("scroll", scrolled);
      el.removeEventListener("focusin", open);
    };
  }, []);

  // another page starts without it
  useEffect(() => drop.current(), [path]);

  return <footer ref={box} className={className}>{children}</footer>;
}
