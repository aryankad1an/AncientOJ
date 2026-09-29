/**
 * What a page shows while it is being fetched: the three nodes and three edges
 * the mark is built from, with a signal running round them. A lit stretch of
 * edge travels the triangle at an even speed, and each node takes the accent
 * as the signal reaches it, so the figure reads as a walk through a graph.
 *
 * The edges carry `pathLength`, so the trail and the node timings are written
 * in percent of the loop rather than in measured lengths. Drawn in
 * `currentColor`, so it takes the ink of whatever it stands in.
 */
export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="load" role="status" aria-live="polite">
      <svg className="load__g" viewBox="0 0 48 48" aria-hidden focusable="false">
        {/* top, then right, then left, and back: the order the signal walks */}
        <path className="load__e" d="M24 13 L37 35 L11 35 Z" pathLength={100} />
        <path className="load__trail" d="M24 13 L37 35 L11 35 Z" pathLength={100} />
        <circle className="load__n load__n--a" cx="24" cy="13" r="4" />
        <circle className="load__n load__n--b" cx="37" cy="35" r="4" />
        <circle className="load__n load__n--c" cx="11" cy="35" r="4" />
      </svg>
      <span className="mono dim load__t">{label}</span>
    </div>
  );
}
