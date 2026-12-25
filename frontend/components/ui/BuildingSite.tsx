"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { FINISHED, GROUND, JIB, LOOP, MAST, PALLET, TREE, VERDICTS, scene } from "@/lib/site";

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

/** A lattice between two rails: the crosses of a mast or a jib. */
const lattice = (from: number, to: number, step: number, at: (along: number, side: 0 | 1) => string) => {
  let d = `M${at(from, 0)}`;
  let side: 0 | 1 = 1;
  for (let a = from + step; a <= to; a += step, side = side ? 0 : 1) d += `L${at(a, side)}`;
  return d;
};

const TIP = 604;
const BACK = 34;
const TOP = JIB - 34;

/* what does not move, drawn once */
const GROUNDS = (
  <>
    <g className="bsite__plan">
      {TREE.map((n, i) => n.up !== null && (
        <line key={i} x1={n.x} y1={n.y} x2={TREE[n.up].x} y2={TREE[n.up].y} />
      ))}
      {TREE.map((n, i) => <circle key={i} cx={n.x} cy={n.y} r={n.r} />)}
    </g>
    <path className="bsite__line" d={`M8 ${GROUND}H632`} />
    <path className="bsite__faint" d={Array.from({ length: 39 }, (_, i) => `M${20 + i * 16} ${GROUND}l-9 10`).join("")} />
    <path className="bsite__line" d={`M${PALLET.x - 34} ${PALLET.y + 1}h68M${PALLET.x - 26} ${PALLET.y + 1}v7M${PALLET.x} ${PALLET.y + 1}v7M${PALLET.x + 26} ${PALLET.y + 1}v7`} />
  </>
);
const CRANE = (
  <>
    {/* the mast, its foot, and the cab under the jib */}
    <path className="bsite__faint" d={lattice(JIB + 22, GROUND - 6, 20, (y, side) => `${MAST + (side ? 9 : -9)} ${y}`)} />
    <path className="bsite__line" d={`M${MAST - 9} ${JIB + 10}V${GROUND}M${MAST + 9} ${JIB + 10}V${GROUND}`} />
    <path className="bsite__solid" d={`M${MAST - 26} ${GROUND - 7}h52v7h-52z`} />
    <path className="bsite__cab" d={`M${MAST + 9} ${JIB + 4}h22l5 12v12h-27z`} />
    <path className="bsite__window" d={`M${MAST + 17} ${JIB + 9}h11l4 9h-15z`} />
    {/* the jib, the ties that hold it up, and the weight behind */}
    <path className="bsite__faint" d={lattice(MAST + 10, TIP, 14, (x, side) => `${x} ${side ? JIB - 12 : JIB}`)} />
    <path className="bsite__line" d={`M${BACK} ${JIB}H${TIP}L${TIP - 12} ${JIB - 12}H${MAST}M${MAST - 9} ${JIB + 10}V${JIB}L${MAST} ${TOP}L${MAST + 9} ${JIB}V${JIB + 10}`} />
    <path className="bsite__faint" d={`M${MAST} ${TOP}L${BACK + 6} ${JIB}M${MAST} ${TOP}L${MAST + 210} ${JIB - 12}M${MAST} ${TOP}L${MAST + 400} ${JIB - 12}`} />
    <path className="bsite__solid" d={`M${BACK} ${JIB}h26v22h-26z`} />
    <circle className="bsite__lamp" cx={MAST} cy={TOP - 4} r="3.5" />
  </>
);

/**
 * What stands where a section is still being built: a crane putting up the
 * site's own mark, node by node. The tree is judged once it is up, fails, falls
 * down, and is begun again. Decoration, so it is kept from a screen reader; and
 * for somebody who asked for no motion it is the finished tree, standing still.
 */
export function BuildingSite() {
  const still = useSyncExternalStore(watch, () => window.matchMedia(STILL).matches, () => false);
  const clock = useClock(!still);
  const attempt = Math.floor(clock / LOOP);
  const { trolley, hook, nodes, beams, rings, signals, placed, phase } = scene(still ? FINISHED : clock % LOOP);

  return (
    <div className="bsite" aria-hidden>
      <svg viewBox="0 0 640 388" focusable="false">
        {GROUNDS}
        {CRANE}
        {beams.map((b, i) => (
          <g key={i} opacity={b.shown}>
            <line className="bsite__beam" x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} />
            {b.spark && <circle className="bsite__spark" cx={b.x2} cy={b.y2} r="7" />}
          </g>
        ))}
        {signals.map((s, i) => <circle key={i} className="bsite__signal" cx={s.x} cy={s.y} r="8" />)}
        {rings.map((r, i) => <circle key={i} className="bsite__ring" cx={r.x} cy={r.y} r={r.r} opacity={r.shown} />)}
        {nodes.map((n, i) => n.shown > 0 && (
          <g key={i} opacity={n.shown}>
            <circle className="bsite__node" cx={n.x} cy={n.y} r={n.r * n.size} />
            {n.lit > 0 && <circle className="bsite__lit" cx={n.x} cy={n.y} r={n.r * n.size} opacity={n.lit} />}
          </g>
        ))}
        {/* the trolley, the cable, and the hook at its end */}
        <path className="bsite__line" d={`M${trolley} ${JIB + 6}L${hook.x} ${hook.y}`} />
        <path className="bsite__solid" d={`M${trolley - 10} ${JIB - 2}h20v8h-20z`} />
        <path className="bsite__hook" transform={`translate(${hook.x} ${hook.y}) rotate(${(-hook.angle * 180) / Math.PI})`}
          d="M0 -5v6a4 4 0 1 1 -4 4" />
      </svg>
      <p className="bsite__say mono dim">
        <span>attempt {attempt + 1}</span>
        <span data-bad={phase === "failed" || undefined}>
          {phase === "building" ? `${placed} of ${TREE.length} nodes`
            : phase === "judging" ? "judging…" : VERDICTS[attempt % VERDICTS.length]}
        </span>
      </p>
    </div>
  );
}
