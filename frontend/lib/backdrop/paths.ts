/** A maze with no dead ends and more ways than one to a place, which can be changed and still is one. */

/** A cell of the floor. */
export type Cell = readonly [x: number, z: number];
const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

/** Mazes over the largest piece of floor in one of `cells`. Whoever is in those `seen` never has to leave them to go on. */
export function paths(cells: readonly Cell[], chance: () => number, seen: ReadonlySet<number> = new Set(cells.keys())) {
  const at = new Map(cells.map(([x, z], i) => [`${x} ${z}`, i]));
  const beside = cells.map(([x, z]) => WAYS.flatMap(([dx, dz]) => at.get(`${x + dx} ${z + dz}`) ?? []));
  const open = cells.map(() => new Set<number>());
  const any = <T,>(of: readonly T[]) => of[Math.floor(chance() * of.length)];

  const join = (a: number, b: number) => { open[a].add(b); open[b].add(a); };

  /** How many ways on there are from a cell: from one that is seen, those to others that are. */
  const on = (n: number) => { let all = 0; for (const m of open[n]) if (!seen.has(n) || seen.has(m)) all++; return all; };

  // dug from a cell as far as it goes, then from the last one that has a way left
  const dug = new Set<number>();
  let inside: number[] = [];
  for (const first of [...seen, ...cells.keys()]) {
    if (dug.has(first)) continue;
    const piece = [first];
    dug.add(first);
    // what is seen comes first, so that it hangs together
    for (const only of [true, false]) for (const line = [...piece]; line.length;) {
      const from = line.at(-1)!, to = any(beside[from].filter((n) => !dug.has(n) && (!only || seen.has(n))));
      if (to === undefined) { line.pop(); continue; }
      join(from, to);
      dug.add(to);
      piece.push(to);
      line.push(to);
    }
    if (piece.length > inside.length) inside = piece;
  }

  // where it comes to an end it is opened up again, onto another end if there is one beside it
  for (const n of inside) if (on(n) < 2) {
    const shut = beside[n].filter((m) => !open[n].has(m) && (!seen.has(n) || seen.has(m))), to = any(shut.filter((m) => on(m) < 2)) ?? any(shut);
    if (to !== undefined) join(n, to);
  }

  const back = new Int32Array(cells.length), next = new Int32Array(cells.length);
  /** The shortest way from one cell to another, both of them in it. */
  const way = (from: number, to: number): number[] => {
    back.fill(-1);
    back[to] = next[0] = to;
    for (let i = 0, end = 1; i < end && next[i] !== from; i++) for (const m of open[next[i]]) if (back[m] < 0) {
      back[m] = next[i];
      next[end++] = m;
    }
    if (back[from] < 0) return [];
    const line = [from];
    for (let n = from; n !== to;) line.push((n = back[n]));
    return line;
  };

  return {
    /** the cells of the maze */
    inside,
    find: (x: number, z: number) => { const n = at.get(`${x} ${z}`); return n !== undefined && open[n].size ? n : undefined; },
    joined: (a: number, b: number) => open[a].has(b),
    /** The cells there is a way to, straight from one. */
    from: (n: number): ReadonlySet<number> => open[n],
    way,
    /** Takes a wall away, and puts one up somewhere on the round that this makes: not between the two in `keep`, nor where it would leave a dead end. */
    change(keep: readonly [number, number]) {
      const a = any(inside), b = a === undefined ? undefined : any(beside[a].filter((n) => !open[a].has(n)));
      if (b === undefined) return;
      const round = way(a, b);
      join(a, b);
      const places = round.slice(1).map((n, i) => [round[i], n] as const).filter(([p, q]) => on(p) > 2 && on(q) > 2 && !(keep.includes(p) && keep.includes(q)));
      const [p, q] = any(places) ?? [a, b];
      open[p].delete(q);
      open[q].delete(p);
    },
  };
}
