"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { msOf, still } from "@/lib/motion";

/**
 * Slides one bar from the choice that was marked to the one that is now. At
 * rest the marked cell draws its own fill, so nothing has to be measured until
 * the mark moves, and a switch that has just come wraps and resizes as text does.
 * `box` goes on the row of choices, `bar` on the empty element that travels in it.
 */
export function useSlide() {
  const box = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const last = useRef<Element | null>(null);
  const under = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const row = box.current!;
    const el = bar.current!;
    const to = [...row.children].find((c): c is HTMLElement => c.getAttribute("data-on") === "true") ?? null;
    const was = last.current;
    last.current = to;
    if (!to || !was || was === to || !row.contains(was) || !el.animate || still()) return;

    // pressed again half way, it sets off from where it is
    const from = (under.current ? el : was).getBoundingClientRect();
    under.current?.cancel();
    const at = to.getBoundingClientRect();
    if (!at.width || !from.width) return;
    row.dataset.sliding = "";
    el.style.cssText = `left:${to.offsetLeft}px;top:${to.offsetTop}px;width:${to.offsetWidth}px;height:${to.offsetHeight}px`;
    const css = getComputedStyle(row);
    const made = el.animate(
      [{ transform: `translate(${from.left - at.left}px, ${from.top - at.top}px) scale(${from.width / at.width}, ${from.height / at.height})` }, { transform: "none" }],
      { duration: msOf(css.getPropertyValue("--t-slide")), easing: css.getPropertyValue("--ease-draw").trim() || "ease-out" },
    );
    under.current = made;
    made.onfinish = () => {
      if (under.current !== made) return;
      under.current = null;
      delete row.dataset.sliding;
    };
  });

  useEffect(() => () => under.current?.cancel(), []);

  return { box, bar };
}
