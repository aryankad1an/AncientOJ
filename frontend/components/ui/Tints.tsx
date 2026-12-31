import type { Piece } from "@/lib/snippet";

/** Code in its colours, which globals.css gives to what it stands in. */
export const Tints = ({ of: pieces }: { of: Piece[] }) =>
  pieces.map((p, i) => (p.k ? <i key={i} data-t={p.k}>{p.t}</i> : p.t));
