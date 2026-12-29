/** Digging a maze out of a solid block, and finding the longest way through it. */

export interface Ground {
  nx: number;
  nz: number;
  /** 1 where it may be dug */
  usable: Uint8Array;
}

/**
 * Depth-first search, by several diggers at once. Rooms stand on the odd cells
 * of the grid and the cell between two of them is a wall, or a door once dug.
 * Every room that may be dug is; the rooms that can reach one another end up
 * joined with one way, and no more, between any two.
 */
export function maze({ nx, nz, usable }: Ground, random: () => number = Math.random) {
  const open = new Uint8Array(nx * nz);
  const tree = new Int32Array(nx * nz).fill(-1);
  const isRoom = (i: number) => (i % nx) % 2 === 1 && Math.floor(i / nx) % 2 === 1;
  const pick = <T>(from: T[]) => from[Math.floor(random() * from.length)];

  /** The rooms beside one, each with the cell between. */
  const beside = (i: number) => {
    const x = i % nx, z = Math.floor(i / nx), found: { room: number; wall: number }[] = [];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = x + 2 * dx, q = z + 2 * dz;
      if (p < 0 || q < 0 || p >= nx || q >= nz) continue;
      const room = q * nx + p, wall = (z + dz) * nx + x + dx;
      if (usable[room] && usable[wall]) found.push({ room, wall });
    }
    return found;
  };

  const rooms: number[] = [];
  for (let i = 0; i < nx * nz; i++) if (usable[i] && isRoom(i)) rooms.push(i);
  for (let i = rooms.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rooms[i], rooms[j]] = [rooms[j], rooms[i]];
  }

  let trees = 0, next = 0;
  const diggers = Array.from({ length: Math.min(12, Math.max(3, Math.round(rooms.length / 110))) }, () => ({ own: -1, way: [] as number[] }));
  const dig = (i: number, own: number) => { open[i] = 1; tree[i] = own; return i; };

  return {
    open,
    rooms,
    diggers: diggers.length,
    /** One room more for every digger; what they dug, or nothing once there is nothing left to dig. */
    step(): number[] {
      const dug: number[] = [];
      for (const d of diggers) {
        let on = false;
        while (d.way.length && !on) {
          const ways = beside(d.way[d.way.length - 1]).filter(({ room }) => !open[room]);
          if (!ways.length) { d.way.pop(); continue; }
          const { room, wall } = pick(ways);
          dug.push(dig(wall, d.own), dig(room, d.own));
          d.way.push(room);
          on = true;
        }
        if (on) continue;
        // nowhere left to go from here: begin again wherever it is still solid
        while (next < rooms.length && open[rooms[next]]) next++;
        if (next === rooms.length) continue;
        d.own = trees++;
        d.way = [rooms[next]];
        dug.push(dig(rooms[next], d.own));
      }
      return dug;
    },
    /** One door between any two of the diggers' trees that touch; the doors. */
    join(): number[] {
      const up = Array.from({ length: trees }, (_, i) => i);
      const root = (k: number) => { while (up[k] !== k) k = up[k] = up[up[k]]; return k; };
      const doors: number[] = [];
      for (const i of rooms) for (const { room, wall } of beside(i)) {
        if (open[wall]) continue;
        const a = root(tree[i]), b = root(tree[room]);
        if (a === b) continue;
        up[a] = b;
        doors.push(dig(wall, tree[i]));
      }
      return doors;
    },
    /** Breadth-first search, twice: the longest way there is, cell by cell. */
    longest(): number[] {
      const reach = (from: number) => {
        const came = new Map<number, { room: number; wall: number } | null>([[from, null]]);
        const queue = [from];
        for (const at of queue) for (const { room, wall } of beside(at)) {
          if (!open[wall] || came.has(room)) continue;
          came.set(room, { room: at, wall });
          queue.push(room);
        }
        return { last: queue[queue.length - 1], came };
      };
      const seen = new Set<number>();
      let most: ReturnType<typeof reach> | null = null;
      for (const i of rooms) {
        if (!open[i] || seen.has(i)) continue;
        const part = reach(i);
        for (const r of part.came.keys()) seen.add(r);
        if (!most || part.came.size > most.came.size) most = part;
      }
      if (!most) return [];
      const { last, came } = reach(most.last);
      const path = [last];
      for (let back = came.get(last); back; back = came.get(back.room)) path.push(back.wall, back.room);
      return path;
    },
  };
}
