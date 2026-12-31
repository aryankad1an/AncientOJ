import type { SVGProps } from "react";

/**
 * A mark on the 16px grid every icon here is drawn on, in the ink of the words
 * around it, which say what it stands for. `round` is for strokes whose ends
 * and corners are round.
 */
export function Glyph({ size, weight, round = false, ...svg }: {
  size: number;
  /** how thick its strokes are, on the grid */
  weight: number;
  round?: boolean;
} & SVGProps<SVGSVGElement>) {
  const ends = round ? "round" : undefined;
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={weight}
      strokeLinecap={ends} strokeLinejoin={ends} aria-hidden {...svg} />
  );
}

/** The arrow of a thing that folds. It points down, and its button turns it. */
export const Chevron = () => (
  <svg viewBox="0 0 12 12" aria-hidden>
    <path d="M3 4.5 L6 7.5 L9 4.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
  </svg>
);
