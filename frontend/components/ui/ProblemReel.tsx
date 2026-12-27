"use client";

import { useClock } from "@/lib/clock";
import { REEL, SOLVED, reel } from "@/lib/reel";
import { HEIGHT, WIDTH, type Shape } from "@/lib/reel/shape";

const colour = (hot: number) => `color-mix(in srgb, var(--accent) ${Math.round(hot * 100)}%, var(--ink))`;

function Drawn({ s: { k, n, o, hot, t } }: { s: Shape }) {
  if (o <= 0.004) return null;
  const fill = { fill: colour(hot), opacity: o };
  switch (k) {
    case "rect":
      return <rect x={n[0]} y={n[1]} width={Math.max(0, n[2])} height={Math.max(0, n[3])} {...fill} />;
    case "box":
      return <rect className="reel__box" x={n[0]} y={n[1]} width={Math.max(0, n[2])} height={Math.max(0, n[3])} stroke={colour(hot)} opacity={o} />;
    case "dot":
      return <circle cx={n[0]} cy={n[1]} r={n[2]} {...fill} />;
    case "line":
      return <line x1={n[0]} y1={n[1]} x2={n[2]} y2={n[3]} strokeWidth={n[4]} strokeLinecap="round" stroke={colour(hot)} opacity={o} />;
    case "text":
      return <text className="reel__t" x={n[0]} y={n[1]} fontSize={n[2]} {...fill}>{t}</text>;
  }
}

/**
 * Fifteen problems, each solved a step at a time with a word on what is being
 * done, one after another and round again. It is decoration, so it is kept from
 * a screen reader; and for somebody who asked for no motion it is the first of
 * them, solved.
 */
export function ProblemReel() {
  const clock = useClock();
  const { n, shapes, says, said, shown, along } = reel(clock ?? SOLVED);
  const { title, asks } = REEL[n];

  return (
    <figure className="reel" aria-hidden>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} focusable="false" opacity={shown}>
        {shapes.map((s, i) => <Drawn key={i} s={s} />)}
      </svg>
      <p className="reel__says mono plain" style={{ opacity: said * shown }}>{says}</p>
      <figcaption>
        <span className="reel__marks">
          {REEL.map((p, i) => (
            <span key={p.title}><i style={{ transform: `scaleX(${i < n ? 1 : i === n ? along : 0})` }} /></span>
          ))}
        </span>
        <span className="reel__name" style={{ opacity: shown }}>
          <span className="mono dim">{String(n + 1).padStart(2, "0")}</span>
          <strong>{title}</strong>
          <span className="reel__asks">{asks}</span>
        </span>
      </figcaption>
    </figure>
  );
}
