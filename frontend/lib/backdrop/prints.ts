/** The marks left on a floor, which fade. Only those there are cost anything. */
import type { Grid } from "./blocks";

export function prints({ nx, nz }: Pick<Grid, "nx" | "nz">, fades: number) {
  /** for each cell, how fresh the print on it is, and how fresh one of the accent */
  const cells = new Float32Array(nx * nz * 2);
  const live: number[] = [];
  let changed = false;
  return {
    cells,
    put(cell: number, hot: boolean) {
      const i = cell * 2 + (hot ? 1 : 0);
      if (!cells[i]) live.push(i);
      cells[i] = 1;
      changed = true;
    },
    fade(dt: number) {
      const by = dt / fades;
      if (!by || !live.length) return;
      let kept = 0;
      for (const i of live) if ((cells[i] = Math.max(0, cells[i] - by))) live[kept++] = i;
      live.length = kept;
      changed = true;
    },
    /** What there is now, if it is not what was taken last. */
    take(): Float32Array | undefined {
      if (!changed) return undefined;
      changed = false;
      return cells;
    },
  };
}
