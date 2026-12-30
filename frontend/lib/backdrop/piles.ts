/**
 * Slabs dropped on the squares of a floor. They fall, bounce a little and lie one on another; the top one of a pile that
 * stands too far above the square beside it goes over its edge and comes down there, and that may be too much for the
 * next. The floor takes the piles in from below, so there is never more than it can hold.
 */
import { hash } from "./noise";

/** How thick a slab is, and how high it is dropped from, where its square is 2 wide. */
export const THIN = 0.36, DROP = 6;
const PULL = 17, BOUNCE = 0.3, SINK = 0.24;
/** How hard a slab is pulled round, and the push that just gets it over. */
const SWING = 7, PUSH = Math.sqrt(2 * SWING) * 1.12;
const BESIDE = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

export interface Slab {
  /** how high its underside is, and how fast that is changing */
  y: number;
  speed: number;
  /** seconds it has lain still */
  rest: number;
  /** its own shade, 0 to 1 */
  tone: number;
  /** on its way over: the square it comes from, which way, how far round and how fast */
  over?: { from: Square; dx: number; dz: number; angle: number; speed: number };
}
export interface Square { x: number; z: number; pile: Slab[] }

/** `spots` are the squares there are, by column and row; `most` slabs lie on them, and one more comes every `every` seconds. */
export function piles(spots: readonly (readonly [number, number])[], { most, every }: { most: number; every: number }) {
  const squares: Square[] = spots.map(([x, z]) => ({ x, z, pile: [] }));
  const at = new Map(squares.map((s) => [`${s.x},${s.z}`, s]));
  const swinging = new Set<Slab>();
  let drawn = 0, wait = 0;
  const chance = () => hash(++drawn, 7, 3);
  /** The few squares they come down on for now, and how many more each gets: shared out evenly, nothing would ever be too high. */
  const aims: { on: Square; left: number }[] = [];

  const top = ({ pile }: Square) => (pile.length ? pile[pile.length - 1].y + THIN : 0);
  /** Whether nothing is in the air over a square. */
  const calm = (s: Square) => !s.pile.some((b) => !b.rest) && ![...swinging].some((b) => b.over!.from === s);

  const drop = () => {
    const i = Math.floor(chance() * Math.ceil(squares.length / 12));
    if (!aims[i]?.left) aims[i] = { on: squares[Math.floor(chance() * squares.length)], left: 7 + Math.floor(chance() * 7) };
    const { on } = aims[i];
    if (!calm(on)) return;
    aims[i].left--;
    on.pile.push({ y: Math.max(DROP, top(on) + 2), speed: 0, rest: 0, tone: chance() });
  };

  /** Sends the top slab over the side where it has furthest to fall, if that is far enough. */
  const topple = (from: Square) => {
    const far = from.pile.length && calm(from) ? (chance() < 0.25 ? 3 : 4) : Infinity;
    let best: { to: Square; dx: number; dz: number } | undefined, least = top(from) - far * THIN + 0.01;
    const turn = Math.floor(chance() * 4);
    for (let i = 0; i < 4; i++) {
      const [dx, dz] = BESIDE[(i + turn) % 4], to = at.get(`${from.x + dx},${from.z + dz}`);
      if (to && calm(to) && top(to) < least) { best = { to, dx, dz }; least = top(to) - 0.01; }
    }
    if (!best) return;
    const slab = from.pile.pop()!, { to, dx, dz } = best;
    Object.assign(slab, { rest: 0, speed: 0, over: { from, dx, dz, angle: 0, speed: PUSH } });
    swinging.add(slab);
    to.pile.push(slab);
  };

  return {
    squares,
    step(dt: number) {
      if (!squares.length) return;
      if ((wait -= dt) <= 0) { drop(); wait += every * (0.5 + chance()); }

      let held = 0, oldest: Square | undefined;
      for (const s of squares) {
        const [first] = s.pile, going = first?.y < 0;
        held += s.pile.length - (going ? 1 : 0);
        if (first && !going && (!oldest || first.rest > oldest.pile[0].rest)) oldest = s;
      }
      for (const s of squares) {
        const [first] = s.pile;
        // one that has begun to go down goes all the way
        if (first && (first.y < 0 || (held > most && s === oldest))) {
          first.y -= SINK * dt;
          if (first.y <= -THIN) {
            s.pile.shift();
            // the next one is down on the floor, not on its way into it
            if (s.pile.length) s.pile[0].y = Math.max(0, s.pile[0].y);
          }
        }
        let ground = s.pile[0]?.y < 0 ? s.pile[0].y : 0, landed = false;
        for (const b of s.pile) {
          if (b.over) {
            const o = b.over;
            o.speed -= SWING * Math.cos(o.angle) * dt;
            o.angle += o.speed * dt;
            // past the edge it slides off as it turns
            if (o.angle > Math.PI / 2) { b.speed -= PULL * 0.5 * dt; b.y = Math.max(ground + THIN, b.y + b.speed * dt); }
            if (o.angle >= Math.PI) { b.y -= THIN; delete b.over; swinging.delete(b); }
          } else {
            b.speed -= PULL * dt;
            b.y += b.speed * dt;
            if (b.y <= ground) {
              b.y = ground;
              b.speed = b.speed < -1.5 ? -b.speed * BOUNCE : 0;
              if (!b.speed) { landed ||= !b.rest; b.rest += dt; }
            }
          }
          ground = b.y + THIN;
        }
        if (landed) topple(s);
      }
    },
  };
}
