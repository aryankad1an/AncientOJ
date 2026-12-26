"use client";

import { useClock } from "@/lib/clock";
import { BARS, SOLVED, area, histogram } from "@/lib/histogram";

/** A bar and the gap after it, and one unit of height. */
const STEP = 40;
const WIDE = 32;
const UNIT = 21;
const LEFT = 18;
const FLOOR = 160;

/**
 * The largest rectangle in a histogram, found over and over: a rectangle tries
 * one place after another and stays on the best, then the bars change. It is
 * decoration, so it is kept from a screen reader; and for somebody who asked
 * for no motion it is one histogram, solved.
 */
export function LiveHistogram() {
  const clock = useClock();
  const { heights, rect, shown, best, at, said } = histogram(clock ?? SOLVED);
  const x = LEFT + rect.x * STEP;
  const w = rect.w * STEP - (STEP - WIDE);
  const y = FLOOR - rect.h * UNIT;
  const across = at.to - at.from + 1;
  const label = { className: "art__label hist__say", x: x + w / 2, y: (y + FLOOR) / 2 + 3.5 };

  return (
    <figure className="hist" aria-hidden>
      <svg viewBox="0 0 348 186" focusable="false">
        {heights.map((h, i) => (
          <rect key={i} className="hist__bar" x={LEFT + i * STEP} y={FLOOR - h * UNIT} width={WIDE} height={h * UNIT} />
        ))}
        <path className="hist__floor" d={`M${LEFT - 4} ${FLOOR}H${LEFT + BARS * STEP - 4}`} />
        <g opacity={shown}>
          <rect className="hist__try" x={x} y={y} width={w} height={rect.h * UNIT} />
          <rect className="hist__best" x={x} y={y} width={w} height={rect.h * UNIT} opacity={best} />
          {/* its area while it is a try, which fits over a single bar; how that comes about once it is the largest */}
          <text {...label} opacity={said * (1 - best)}>{area(at)}</text>
          <text {...label} opacity={said * best}>{across} × {at.high} = {area(at)}</text>
        </g>
      </svg>
      <figcaption className="mono dim">Largest rectangle in a histogram</figcaption>
    </figure>
  );
}
