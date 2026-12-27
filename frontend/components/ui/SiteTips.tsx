"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { BarButton } from "./BarButton";
import { useModKey } from "./Keys";
import { TextButton } from "./TextButton";
import { toast } from "./Toast";
import { CALM_MS, EVERY_MS, READ_MS, WRITING_MS, dueTip, keepTips, markSeen, placeOf, tipsKept, useTipsOn, type SiteTip } from "@/lib/tips";

/** between the box and the place, for the arrow */
const GAP = 50;
/** between the arrow's point and the place, and between the box and the window's edge */
const AIR = 9;
/** how far to the side of the place the box stands, so that the arrow has a bend */
const ASIDE = 64;

/** what is open or being said already is not talked over */
const TAKEN = ".pop__panel, .menu__list, .toast, .tip[data-on]";
const WRITING = "input, textarea, [contenteditable]";

type Pose = { left: number; top: number; arrow: string; head: string; ring: { x: number; y: number; w: number; h: number } };

/** Where the box goes and how the arrow runs from it to the place: under it, or above where there is more room. */
function pose(at: DOMRect, w: number, h: number): Pose {
  const wide = document.documentElement.clientWidth;
  const cx = at.left + at.width / 2;
  const below = window.innerHeight - at.bottom;
  const under = below >= h + GAP + AIR || below >= at.top;
  // it leans in from the nearer edge
  const aside = cx > wide / 2 ? -ASIDE : ASIDE;
  const left = Math.max(AIR, Math.min(cx + aside - w / 2, wide - w - AIR));
  const top = under ? at.bottom + GAP : at.top - GAP - h;
  const from = under ? top : top + h;
  const to = under ? at.bottom + AIR : at.top - AIR;
  const start = Math.max(left + 22, Math.min(left + w / 2, left + w - 22));
  const back = under ? 8 : -8;
  const mid = (from + to) / 2;
  // a place as wide as the window is ringed inside it
  const x = Math.max(1, at.left - 4);
  const y = Math.max(1, at.top - 4);
  return {
    left,
    top,
    arrow: `M${start} ${from}C${start} ${mid} ${cx} ${mid + back} ${cx} ${to}`,
    head: `M${cx - 6} ${to + back}L${cx} ${to}L${cx + 6} ${to + back}`,
    ring: { x, y, w: Math.min(at.right + 4, wide - 1) - x, h: Math.min(at.bottom + 4, window.innerHeight - 1) - y },
  };
}

/**
 * Now and then, on a page that has been left alone for a while, one tip about
 * something in sight: a box, and an arrow to the place. It takes neither the
 * focus nor the page: a press anywhere else, typing, or the place going out of
 * sight puts it away. The layout holds the only one.
 */
export function SiteTips() {
  const on = useTipsOn();
  const path = usePathname();
  const [tip, setTip] = useState<SiteTip | null>(null);
  const [at, setAt] = useState<Pose | null>(null);
  const [more, setMore] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const since = useRef(0);
  const mod = useModKey();

  const show = useCallback((next: SiteTip | null) => {
    setAt(null);
    setTip(next);
    if (!next) return;
    since.current = Date.now();
    keepTips({ last: Date.now() });
    setMore(!!dueTip(next.id));
  }, []);
  const close = useCallback(() => {
    if (tip && Date.now() - since.current >= READ_MS) markSeen(tip.id);
    show(null);
  }, [tip, show]);

  // another page: what it was about is gone
  const [was, setWas] = useState(path);
  if (was !== path) {
    setWas(path);
    setTip(null);
    setAt(null);
  }

  /* waits for a quiet moment */
  useEffect(() => {
    if (!on || tip) return;
    let last = Date.now();
    const stir = () => {
      last = Date.now();
    };
    const look = () => {
      const writing = document.activeElement?.matches(WRITING);
      if (document.hidden || Date.now() - last < (writing ? WRITING_MS : CALM_MS)) return;
      if (Date.now() - tipsKept().last < EVERY_MS || document.querySelector(TAKEN)) return;
      const next = dueTip();
      if (next) show(next);
    };
    const timer = setInterval(look, 1000);
    const stirs = ["keydown", "pointerdown", "scroll", "wheel"] as const;
    stirs.forEach((e) => document.addEventListener(e, stir, { capture: true, passive: true }));
    return () => {
      clearInterval(timer);
      stirs.forEach((e) => document.removeEventListener(e, stir, true));
    };
  }, [on, tip, path, show]);

  /* stays with its place, whatever moves on the page, and goes when that does */
  useLayoutEffect(() => {
    if (!tip) return;
    let frame = 0;
    let drawn = "";
    const follow = () => {
      const place = placeOf(tip.at);
      if (!place || !box.current) return close();
      const next = pose(place.box, box.current.offsetWidth, box.current.offsetHeight);
      const key = JSON.stringify(next);
      if (key !== drawn) setAt(next);
      drawn = key;
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [tip, close]);

  useEffect(() => {
    if (!tip) return;
    const press = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // it is the tip that is being put away, not what is under it
        e.preventDefault();
        e.stopPropagation();
        close();
      } else if (e.key.length === 1 && !box.current?.contains(e.target as Node)) close();
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [tip, close]);

  const says = tip?.text.replaceAll("{mod}", mod);
  return (
    <>
      <span className="sr-only" role="status">{says && `Tip: ${says}`}</span>
      {tip && (
        <div className="stip" key={tip.id} data-placed={at ? "" : undefined}>
          <svg className="stip__art" aria-hidden>
            {at && (
              <>
                <rect className="stip__ring" x={at.ring.x} y={at.ring.y} width={at.ring.w} height={at.ring.h} />
                <path className="stip__arrow" pathLength={1} d={at.arrow} />
                <path className="stip__head" d={at.head} />
              </>
            )}
          </svg>
          <div className="stip__box" ref={box} role="dialog" aria-label="Tip" style={at ? { left: at.left, top: at.top } : undefined}>
            <span className="mono acc stip__name">Tip</span>
            <p>{says}</p>
            <div className="stip__acts">
              <BarButton on onClick={() => { markSeen(tip.id); show(null); }}>got it</BarButton>
              {more && <BarButton onClick={() => { markSeen(tip.id); show(dueTip()); }}>next tip</BarButton>}
              <TextButton onClick={() => {
                markSeen(tip.id);
                show(null);
                keepTips({ off: true });
                toast("Tips are off. Help has the switch to bring them back");
              }}>no more tips</TextButton>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
