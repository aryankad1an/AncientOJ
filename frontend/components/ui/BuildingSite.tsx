"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { FINISHED, GROUND, JIB, LOOP, MAST, TREE, VERDICTS, exposure, scene, smearPiece, smearRig } from "@/lib/site";

const STILL = "(prefers-reduced-motion: reduce)";
const watch = (changed: () => void) => {
  const query = window.matchMedia(STILL);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

/** Seconds since it was first drawn, leaving out any the page was not looked at. */
function useClock(running: boolean) {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!running) return;
    let last: number | undefined;
    let next = requestAnimationFrame(function tick(now) {
      const step = last === undefined ? 0 : Math.min(now - last, 50) / 1000;
      last = now;
      setT((was) => was + step);
      next = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(next);
  }, [running]);
  return t;
}

/**
 * What stands where a section is still being built: a crane putting up the
 * site's own mark, piece by piece. The tree is judged once it is up, fails,
 * falls down, and is begun again. What moves is blurred as a camera would blur
 * it. Decoration, so it is kept from a screen reader; and for somebody who
 * asked for no motion it is the finished tree, standing still.
 */
export function BuildingSite() {
  const still = useSyncExternalStore(watch, () => window.matchMedia(STILL).matches, () => false);
  const clock = useClock(!still);
  const attempt = Math.floor(clock / LOOP);
  const shots = still ? [scene(FINISHED)] : exposure(clock % LOOP);
  const { phase } = shots[shots.length - 1];
  const pieces = TREE.map((_, i) => smearPiece(shots, i));

  return (
    <div className="bsite" aria-hidden>
      <svg viewBox="0 16 640 364" focusable="false">
        <path className="bsite__line" d={`M8 ${GROUND + 1}H632M${MAST} ${GROUND}V${JIB}M40 ${JIB}H600`} />
        <path className="bsite__weight" d={`M40 ${JIB}h22v18h-22z`} />
        {smearRig(shots).map(({ at, solid }, k) => (
          <g key={k} opacity={solid}>
            <path className="bsite__line" d={`M${at.trolley} ${JIB}L${at.hook.x} ${at.hook.y}`} />
            <path className="bsite__weight" d={`M${at.trolley - 9} ${JIB - 3}h18v6h-18z`} />
            <circle className="bsite__weight" cx={at.hook.x} cy={at.hook.y} r="3" />
          </g>
        ))}
        {/* every leg goes behind every node, as the end of one is inside the node it stands on */}
        {pieces.map((looks, i) => looks.map(({ at, solid }, k) => at.shown > 0 && at.legs.length > 0 && (
          <path key={`${i}-${k}`} className="bsite__leg" opacity={solid * at.shown}
            d={`M${at.legs[0].x} ${at.legs[0].y}L${at.x} ${at.y}L${at.legs[1].x} ${at.legs[1].y}`} />
        )))}
        {pieces.map((looks, i) => looks.map(({ at, solid }, k) => at.shown > 0 && (
          <circle key={`${i}-${k}`} cx={at.x} cy={at.y} r={at.r} opacity={solid * at.shown}
            fill={`color-mix(in srgb, var(--accent) ${Math.round(at.lit * 100)}%, var(--ink))`} />
        )))}
      </svg>
      <p className="bsite__say mono dim" data-bad={phase === "failed" || undefined}>
        {phase === "building" ? `attempt ${attempt + 1}`
          : phase === "judging" ? "judging…" : VERDICTS[attempt % VERDICTS.length]}
      </p>
    </div>
  );
}
