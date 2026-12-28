"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { canScrollInside } from "@/lib/scroll";

/** how far past the end the wheel has to go to bring it all up */
export const HARD = 260;
/** what still comes of the scroll that arrived at the end counts for this much of that */
const ARRIVING = 0.35;
/** a wheel this long at rest has let go */
export const REST_MS = 150;
/** how much of it shows at most before it has been pulled hard enough */
const PEEK = 0.5;
/** a finger's way past the end that does the same */
const DRAG = 90;
/** the spring it hangs on: quick, and past its place once by a little */
const STIFF = 230;
const DAMP = 23;

const root = () => document.documentElement;
const atEnd = () => root().scrollHeight - window.innerHeight - window.scrollY < 2;

/**
 * What lies under the end of every page, out of sight until the page is pulled
 * up past its end. It gives a little as it is pulled, falls back if let go too
 * soon, and stays once it is up, until the page is scrolled back. A keyboard
 * brings it up by going to a link in it. The page makes room for it, so it
 * covers nothing.
 */
export function PullUp({ className, children }: { className: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const drop = useRef(() => {});
  const path = usePathname();

  useEffect(() => {
    const el = box.current!;
    let height = 0;
    let speed = 0;
    let to = 0;
    let pulled = 0;
    let up = false;
    let frame = 0;
    let last = 0;
    let rest: ReturnType<typeof setTimeout> | undefined;
    /** when the wheel last moved something else, or began by doing so */
    let came = 0;

    const draw = () => {
      const follows = to > 0 && atEnd();
      el.style.height = height ? `${height}px` : "";
      if (follows) window.scrollTo(0, root().scrollHeight);
    };
    const step = (now: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      speed += (STIFF * (to - height) - DAMP * speed) * dt;
      height = Math.max(0, height + speed * dt);
      const done = Math.abs(to - height) < 0.3 && Math.abs(speed) < 4;
      if (done) [height, speed] = [to, 0];
      draw();
      frame = done ? 0 : requestAnimationFrame(step);
    };
    const go = (next: number) => {
      to = next;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
        height = to;
        return draw();
      }
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(step);
    };
    const open = () => {
      clearTimeout(rest);
      up = true;
      go(el.scrollHeight);
    };
    const close = () => {
      clearTimeout(rest);
      pulled = 0;
      up = false;
      if (to) go(0);
    };
    drop.current = close;

    const wheel = (e: WheelEvent) => {
      if (e.defaultPrevented || e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      if (e.deltaY < 0) return close();
      if (up) return;
      const now = performance.now();
      if (!atEnd() || canScrollInside(e.target, root(), e.deltaY)) {
        came = now;
        return;
      }
      const arriving = now - came < REST_MS;
      if (arriving) came = now;
      pulled += (e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * (arriving ? ARRIVING : 1);
      if (pulled >= HARD) return open();
      clearTimeout(rest);
      rest = setTimeout(close, REST_MS);
      go(el.scrollHeight * PEEK * (1 - (1 - pulled / HARD) ** 2));
    };

    /* a finger's own bounce shows the give; what is left to do is to stay, or not */
    let from: number | null = null;
    const down = (e: TouchEvent) => {
      from = e.touches.length === 1 && atEnd() && !canScrollInside(e.target, root(), 1) ? e.touches[0].clientY : null;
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
      if (up && root().scrollHeight - window.innerHeight - window.scrollY > el.scrollHeight) close();
    };

    window.addEventListener("wheel", wheel, { passive: true });
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchend", lift, { passive: true });
    window.addEventListener("scroll", scrolled, { passive: true });
    el.addEventListener("focusin", open);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(rest);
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
