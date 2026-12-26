"use client";

import { useClock } from "@/lib/clock";
import { FINISHED, GROUND, JIB, LOOP, MAST, TIP, TREE, VERDICTS, exposure, sag, scene, smearPiece, smearRig } from "@/lib/site";

/** The far end of the short arm, which the weight hangs from, and the top of the post over the cab. */
const BACK = 26;
const TOP = JIB - 34;
/** Where the tie to the jib is made fast. */
const TIE = 390;

/* what never moves: the foot, the mast, the cab and the post over it, all one shape */
const TOWER = [
  `M${MAST - 24} ${GROUND}v-7h48v7z`,
  `M${MAST - 5} ${GROUND - 7}V${JIB}h10V${GROUND - 7}z`,
  `M${MAST - 5} ${JIB}L${MAST - 1.5} ${TOP}h3L${MAST + 5} ${JIB}z`,
  `M${MAST + 5} ${JIB + 9}h17l5 11v11h-22z`,
].join("");

/** The two arms, thick at the mast and thin at their ends, the long one bent by what hangs from it. */
const arms = (end: number) => {
  const half = (MAST + TIP) / 2;
  return `M${BACK} ${JIB - 2}L${MAST} ${JIB - 4}Q${half} ${JIB - 3.5} ${TIP} ${JIB - 1.5 + end}v3Q${half} ${JIB + 4} ${MAST} ${JIB + 7}L${BACK} ${JIB + 4}z`
    + `M${BACK + 3} ${JIB}h24v24h-24z`;
};

/**
 * What stands where a section is still being built: a crane putting up the
 * site's own mark, piece by piece. The tree is judged once it is up, fails,
 * falls down, and is begun again. What moves is blurred as a camera would blur
 * it. Decoration, so it is kept from a screen reader; and for somebody who
 * asked for no motion it is the finished tree, standing still.
 */
export function BuildingSite() {
  const clock = useClock();
  const attempt = Math.floor((clock ?? 0) / LOOP);
  const shots = clock === null ? [scene(FINISHED)] : exposure(clock % LOOP);
  const { phase, end } = shots[shots.length - 1];
  const pieces = TREE.map((_, i) => smearPiece(shots, i));

  return (
    <div className="bsite" aria-hidden>
      <svg viewBox="0 0 640 380" focusable="false">
        <path className="bsite__line" d={`M8 ${GROUND + 1}H632`} />
        <path className="bsite__line" d={`M${BACK + 15} ${JIB}L${MAST} ${TOP + 1}L${TIE} ${JIB - 2 + sag(TIE, end)}`} />
        {/* one group, so that where its shapes meet they are no darker */}
        <g className="bsite__crane">
          <path d={TOWER} />
          <path d={arms(end)} />
        </g>
        <path className="bsite__window" d={`M${MAST + 10} ${JIB + 13}h10l3.5 8h-13.5z`} />
        {smearRig(shots).map(({ at, solid }, k) => {
          const rail = JIB + 4 + sag(at.trolley, at.end);
          const tilt = (-at.hook.angle * 180) / Math.PI;
          return (
            <g key={k} opacity={solid}>
              {/* two falls of cable, drawn together at the block the hook hangs from */}
              <path className="bsite__cable" d={`M${at.trolley - 5} ${rail}L${at.hook.x - 2} ${at.hook.y - 8}M${at.trolley + 5} ${rail}L${at.hook.x + 2} ${at.hook.y - 8}`} />
              <path className="bsite__rig" d={`M${at.trolley - 11} ${rail - 3}h22v5h-22z`} />
              <g transform={`translate(${at.hook.x} ${at.hook.y}) rotate(${tilt})`}>
                <path className="bsite__rig" d="M-4 -10h8v6h-8z" />
                <path className="bsite__hook" d="M0 -4v3a3.5 3.5 0 1 1 -3.5 3.5" />
              </g>
            </g>
          );
        })}
        {/* every leg goes behind every node, as the end of one is inside the node it stands on */}
        {pieces.map((looks, i) => looks.map(({ at, solid }, k) => at.shown > 0 && at.legs.length > 0 && (
          <path key={`${i}-${k}`} className="bsite__leg" opacity={solid * at.shown}
            d={`M${at.legs[0].x} ${at.legs[0].y}L${at.x} ${at.y}L${at.legs[1].x} ${at.legs[1].y}`} />
        )))}
        {pieces.map((looks, i) => looks.map(({ at, solid }, k) => at.shown > 0 && (
          <circle key={`${i}-${k}`} className="bsite__node" cx={at.x} cy={at.y} r={at.r} opacity={solid * at.shown}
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
