import type { CSSProperties } from "react";

/** A signal running along a hairline: work under way that gives no measure of itself. It stands where its parent puts it. */
export function Sweep({ on = true, beat = 0 }: {
  on?: boolean;
  /** its place among several running at once, each a little behind the one before */
  beat?: number;
}) {
  return <span className="sweep" data-on={on || undefined} style={beat ? { "--beat": beat } as CSSProperties : undefined} aria-hidden />;
}
