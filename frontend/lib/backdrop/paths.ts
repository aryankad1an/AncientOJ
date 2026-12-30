/** A maze with one way from anywhere to anywhere, which can be changed and still is one. */

/** A cell of the floor. */
export type Cell = readonly [x: number, z: number];
const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

/** Mazes over the largest piece of floor in one of `cells`. */
export function paths(cells: readonly Cell[], chance: () => number) {
  const at = new Map(cells.map(([x, z], i) => [`${x} ${z}`, i]));
  const beside = cells.map(([x, z]) => WAYS.flatMap(([dx, dz]) => at.get(`${x + dx} ${z + dz}`) ?? []));
  const open = cells.map(() => new Set<number>());
  const any = <T,>(of: readonly T[]) => of[Math.floor(chance() * of.length)];

  // dug from a cell as far as it goes, then from the last one that has a way left
  const dug = new Set<number>();
  let inside: number[] = [];
  cells.forEach((_, first) => {
    if (dug.has(first)) return;
    const piece = [first], line = [first];
    dug.add(first);
    while (line.length) {
      const from = line.at(-1)!, to = any(beside[from].filter((n) => !dug.has(n)));
      if (to === undefined) { line.pop(); continue; }
      open[from].add(to);
      open[to].add(from);
      dug.add(to);
      piece.push(to);
      line.push(to);
    }
    if (piece.length > inside.length) inside = piece;
  });

  const back = new Int32Array(cells.length), steps = new Int32Array(cells.length), next = new Int32Array(cells.length);
  /** Goes out from a cell over the whole maze, or until it comes to `until`. What it tells holds until the next time. */
  const flood = (from: number, until = -1) => {
    steps.fill(-1);
    steps[from] = 0;
    back[from] = next[0] = from;
    for (let i = 0, end = 1; i < end && next[i] !== until; i++) for (const m of open[next[i]]) if (steps[m] < 0) {
      steps[m] = steps[next[i]] + 1;
      back[m] = next[i];
      next[end++] = m;
    }
    return {
      /** how far it is to a cell, or -1 */
      steps: (to: number) => steps[to],
      /** the way back from a cell to where this began, both of them in it */
      home(to: number) {
        if (steps[to] < 0) return [];
        const line = [to];
        for (let n = to; n !== from;) line.push((n = back[n]));
        return line;
      },
    };
  };
  /** The way from one cell to another. */
  const way = (from: number, to: number) => flood(to, from).home(from);

  return {
    /** the cells of the maze */
    inside,
    find: (x: number, z: number) => { const n = at.get(`${x} ${z}`); return n !== undefined && open[n].size ? n : undefined; },
    joined: (a: number, b: number) => open[a].has(b),
    way, flood,
    /** Takes a wall away, and puts one up somewhere on the way round that this makes. */
    change() {
      const from = any(inside), to = from === undefined ? undefined : any(beside[from].filter((n) => !open[from].has(n)));
      if (to === undefined) return;
      const round = way(from, to), k = Math.floor(chance() * (round.length - 1));
      open[round[k]].delete(round[k + 1]);
      open[round[k + 1]].delete(round[k]);
      open[from].add(to);
      open[to].add(from);
    },
  };
}
