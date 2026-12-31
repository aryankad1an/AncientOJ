"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useModKey } from "./Keys";
import { TextButton } from "./TextButton";
import { TextLink } from "./TextLink";
import { toast } from "./Toast";
import { CALM_MS, EVERY_MS, READ_MS, WRITING_MS, dueTip, keepTips, markSeen, placeOf, tipsKept, useTipsOn, type SiteTip } from "@/lib/tips";

/** between the box and the place, for the arrow */
const GAP = 34;
/** between the arrow's ends and what is at them, and between the box and the window's edge */
const AIR = 6;

/** what is open or being said already is not talked over */
const TAKEN = ".pop__panel, .menu__list, .toast, .tip[data-on], dialog[open]";
const WRITING = "input, textarea, [contenteditable]";

type Pose = { left: number; top: number; arrow: string };

/** Where the box goes, and the arrow straight from it to the place: under it, or above where there is more room. */
function pose(at: DOMRect, w: number, h: number): Pose {
  const wide = document.documentElement.clientWidth;
  const x = Math.round(at.left + at.width / 2) + 0.5;
  const below = window.innerHeight - at.bottom;
  const under = below >= h + GAP + AIR || below >= at.top;
  const top = under ? at.bottom + GAP : at.top - GAP - h;
  const from = under ? top - AIR : top + h + AIR;
  const to = under ? at.bottom + AIR : at.top - AIR;
  const back = to + (under ? 5 : -5);
  return {
    left: Math.max(AIR, Math.min(x - w / 2, wide - w - AIR)),
    top,
    arrow: `M${x} ${from}V${to}M${x - 4} ${back}L${x} ${to}L${x + 4} ${back}`,
  };
}

/**
 * Now and then, on a page that has been left alone for a while, one tip about
 * something in sight: a box, and an arrow to the place. It takes neither the
 * focus nor the page: a press anywhere else, typing, the window changing size,
 * or the place going out of sight puts it away. The layout holds the only one.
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
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", close);
    };
  }, [tip, close]);

  /** It has been read, and another may take its place. */
  const read = (next?: () => SiteTip | null) => {
    if (tip) markSeen(tip.id);
    show(next?.() ?? null);
  };

  const says = tip?.text.replaceAll("{mod}", mod);
  return (
    <>
      <span className="sr-only" role="status">{says && `Tip: ${says}`}</span>
      {tip && (
        <div className="stip" key={tip.id} data-placed={at ? "" : undefined}>
          <svg className="stip__art" aria-hidden>
            {at && <path className="stip__arrow" d={at.arrow} />}
          </svg>
          <div className="stip__box" ref={box} role="dialog" aria-label="Tip" style={at ? { left: at.left, top: at.top } : undefined}>
            <p>
              {says}
              {tip.more && <> <span onClick={() => read()}><TextLink href={tip.more.href}>{tip.more.label}</TextLink></span></>}
            </p>
            <div className="stip__acts">
              <TextButton onClick={() => read()}>got it</TextButton>
              {more && <TextButton onClick={() => read(dueTip)}>next tip</TextButton>}
              <TextButton onClick={() => {
                read();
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
