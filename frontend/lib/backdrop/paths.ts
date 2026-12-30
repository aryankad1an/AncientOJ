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

  /** The way from one cell to another, both of them in it. */
  const way = (from: number, to: number): number[] => {
    const back = new Map([[to, to]]), next = [to];
    for (const n of next) {
      if (n === from) break;
      for (const m of open[n]) if (!back.has(m)) { back.set(m, n); next.push(m); }
    }
    if (!back.has(from)) return [];
    const line = [from];
    while (line.at(-1) !== to) line.push(back.get(line.at(-1)!)!);
    return line;
  };

  return {
    /** the cells of the maze */
    inside,
    find: (x: number, z: number) => { const n = at.get(`${x} ${z}`); return n !== undefined && open[n].size ? n : undefined; },
    joined: (a: number, b: number) => open[a].has(b),
    way,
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
