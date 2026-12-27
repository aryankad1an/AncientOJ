"use client";

import { useClock } from "@/lib/clock";
import { SOLVED, reel } from "@/lib/reel";
import { HEIGHT, WIDTH, type Shape } from "@/lib/reel/shape";

const colour = (hot: number) => `color-mix(in srgb, var(--accent) ${Math.round(hot * 100)}%, var(--ink))`;

function Drawn({ s }: { s: Shape }) {
  if (s.o <= 0.004) return null;
  // the page first, over what is behind it
  return s.solid ? <><Mark s={s} paper /><Mark s={s} /></> : <Mark s={s} />;
}

function Mark({ s: { k, n, o, hot, t }, paper }: { s: Shape; paper?: boolean }) {
  const fill = paper ? { fill: "var(--paper)", opacity: Math.min(1, o * 3) } : { fill: colour(hot), opacity: o };
  switch (k) {
    case "rect":
      return <rect x={n[0]} y={n[1]} width={Math.max(0, n[2])} height={Math.max(0, n[3])} {...fill} />;
    case "box":
      return <rect className="reel__box" x={n[0]} y={n[1]} width={Math.max(0, n[2])} height={Math.max(0, n[3])} stroke={colour(hot)} opacity={o} />;
    case "dot":
      return <circle cx={n[0]} cy={n[1]} r={n[2]} {...fill} />;
    case "ring":
      return <circle className="reel__box" cx={n[0]} cy={n[1]} r={n[2]} stroke={colour(hot)} opacity={o} />;
    case "poly":
      return <polygon points={n.join(" ")} {...fill} />;
    case "curve":
      return <path className="reel__box" d={`M${n[0]} ${n[1]}Q${n[2]} ${n[3]} ${n[4]} ${n[5]}`} stroke={colour(hot)} opacity={o} />;
    case "line":
      return <line x1={n[0]} y1={n[1]} x2={n[2]} y2={n[3]} strokeWidth={n[4]} strokeLinecap="round" stroke={colour(hot)} opacity={o} />;
    case "text":
      return <text className="reel__t" x={n[0]} y={n[1]} fontSize={n[2]} {...fill}>{t}</text>;
  }
}

/**
 * Fifteen problems, each solved a step at a time, one after another and round
 * again, with not a word about them. It is decoration, so it is kept from a
 * screen reader; and for somebody who asked for no motion it is the first of
 * them, solved.
 */
export function ProblemReel() {
  const { shapes } = reel(useClock() ?? SOLVED);
  return (
    <svg className="reel" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} focusable="false" aria-hidden>
      {shapes.map((s, i) => <Drawn key={i} s={s} />)}
    </svg>
  );
}
