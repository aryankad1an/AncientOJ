"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { newId } from "@/lib/labs";

/**
 * Made-up tests for the prototypes of the Tests page. They hold only what the
 * service already returns for a test, so any of the designs can be built for
 * real without a change to it. Nothing here is saved or sent anywhere.
 */

/** right · turned down by the checker · stopped before an answer · not run since it changed · nothing to run */
export type Look = "right" | "wrong" | "stopped" | "waiting" | "empty";

export type T = {
  id: string;
  sample: boolean;
  origin: "typed" | "script";
  lang: string;
  /** empty, the test has a seed of its own */
  seed: string;
  code: string;
  /** the start of the file, where it is a long one */
  input: string;
  inputBytes: number;
  answer: "solution" | "typed";
  /** what the reference solution printed */
  output: string;
  outputBytes: number;
  /** the answer typed by hand */
  expected: string;
  /** printed under a sample */
  note: string;
  look: Look;
  /** what went wrong, or why there is no result */
  said: string;
  ms: number;
};

export const LIMIT_MS = 1000;
export const PROJECT = { name: "Even Rearrangement", code: "P003" };

export const SCENES = ["passing", "failing", "forty"] as const;
export type Scene = (typeof SCENES)[number];

/** The same numbers on every visit, so the server and the browser draw one page. */
function random(seed: number) {
  let x = seed * 7919 + 17;
  return (lo: number, hi: number) => {
    x = (x * 48271) % 2147483647;
    return lo + (x % (hi - lo + 1));
  };
}

type Shape = { t: number; n: number; low?: number; high?: number; step?: number };

/** The first kilobyte or so of a file of `t` cases, and how long all of it would be. */
function file({ t, n, low = 1, high = 1_000_000_000, step = 1 }: Shape, seed: number) {
  const next = random(seed);
  let text = `${t}\n`;
  let made = 0;
  while (made < t && text.length < 1400) {
    const row: number[] = [];
    while (row.length < 2 * n && row.length < 160) row.push(next(low, high) * step);
    text += `${n}\n${row.join(" ")}\n`;
    made++;
  }
  const whole = made === t && 2 * n <= 160;
  return { text: whole ? text : text.slice(0, 1400), bytes: whole ? text.length : Math.round(t * (n * 2 * (String(high * step).length + 0.4) + 5)) };
}

function answers(t: number, seed: number) {
  const next = random(seed + 400);
  const lines = Array.from({ length: Math.min(t, 140) }, () => (next(0, 3) ? next(1, 999_999_999) : 0));
  return { text: `${lines.join("\n")}\n`, bytes: t <= 140 ? lines.join("\n").length + 1 : t * 8 };
}

const program = (about: string, { t, n, high = 1_000_000_000, step = 1 }: Shape) => `${about && `// ${about}\n`}void generate(Rng& rnd) {
    int t = ${t};
    cout << t << "\\n";
    while (t--) {
        int n = ${n};
        cout << n << "\\n";
        set<int> used; // no value twice in one array
        for (int i = 0; i < 2 * n; i++) {
            int x = ${step > 1 ? `${step} * ` : ""}rnd.next(1, ${high});
            while (!used.insert(x).second) x = ${step > 1 ? `${step} * ` : ""}rnd.next(1, ${high});
            if (i) cout << ' ';
            cout << x;
        }
        cout << "\\n";
    }
}
`;

const BLANK: Omit<T, "id"> = {
  sample: false, origin: "typed", lang: "cpp20", seed: "", code: "", input: "", inputBytes: 0,
  answer: "solution", output: "", outputBytes: 0, expected: "", note: "", look: "empty", said: "", ms: 0,
};

const typed = (id: string, input: string, output: string, more: Partial<T> = {}): T =>
  ({ ...BLANK, id, input, inputBytes: input.length, output, outputBytes: output.length, look: "right", ms: 1, ...more });

const scripted = (id: string, about: string, shape: Shape, ms: number, more: Partial<T> = {}): T => {
  const n = Number(id.replace(/\D/g, "")) || 1;
  const [i, o] = [file(shape, n), answers(shape.t, n)];
  return {
    ...BLANK, id, origin: "script", code: program(about, shape),
    input: i.text, inputBytes: i.bytes, output: o.text, outputBytes: o.bytes, look: "right", ms, ...more,
  };
};

const SAMPLE = typed("s1", "3\n1\n4 8\n2\n1 3 6 10\n1\n5 7\n", "0\n2\n0\n", { sample: true });
const EDGE = typed("t6", "1\n1\n1 1000000000\n", "999999999\n");

const passing = (): T[] => [
  SAMPLE,
  scripted("t1", "", { t: 10000, n: 10 }, 34),
  scripted("t2", "one case, n at its limit", { t: 1, n: 100000 }, 312),
  scripted("t3", "every number even", { t: 1000, n: 100, high: 500_000_000, step: 2 }, 41),
  scripted("t4", "small numbers, many repeats", { t: 10000, n: 10, high: 50 }, 28),
  scripted("t5", "n = 1, as many cases as fit", { t: 100000, n: 1 }, 87),
  EDGE,
];

/** What stands otherwise in the set with failures: each is a test of its own, never the one above changed. */
const TROUBLE: Record<string, Partial<T>> = {
  t2: { look: "stopped", said: "over its time limit of 1000 ms", ms: 1000, output: "", outputBytes: 0 },
  t3: { look: "wrong", said: "the checker returned false", answer: "typed", expected: "0\n0\n812\n0\n96\n0\n" },
  t5: { look: "waiting", said: "changed" },
  t6: BLANK,
};
const failing = (): T[] => passing().map((t) => ({ ...t, ...TROUBLE[t.id] }));

const KINDS: [string, Shape][] = [
  ["random, short arrays", { t: 1000, n: 5 }],
  ["one case, n at its limit", { t: 1, n: 100000 }],
  ["every number even", { t: 1000, n: 100, high: 500_000_000, step: 2 }],
  ["small numbers, many repeats", { t: 10000, n: 10, high: 50 }],
  ["n = 1, as many cases as fit", { t: 100000, n: 1 }],
  ["already in order", { t: 500, n: 200 }],
];

const forty = (): T[] => [
  SAMPLE,
  typed("s2", "1\n3\n2 4 6 1 3 5\n", "3\n", { sample: true }),
  ...Array.from({ length: 38 }, (_, i) => {
    const [about, shape] = KINDS[i % KINDS.length];
    const more: Partial<T> = i === 13
      ? { look: "wrong", said: "the checker returned false" }
      : i === 25 || i === 31 ? { look: "stopped", said: "over its time limit of 1000 ms", ms: 1000, output: "", outputBytes: 0 }
      : i > 35 ? { look: "waiting", said: "not run", ms: 0, output: "", outputBytes: 0 } : {};
    return scripted(`t${i + 1}`, about, shape, 18 + ((i * 137) % 420), more);
  }),
];

const MAKE: Record<Scene, () => T[]> = { passing, failing, forty };

/** What is there to run: the script, or what was typed. */
export const isEmpty = (t: T) => !(t.origin === "script" ? t.code : t.input).trim();

/** What its script opens by saying a test is for. */
export const says = (t: T) => (t.origin === "script" && /^\s*(?:\/\/|#)\s*(.+)/.exec(t.code)?.[1]) || "";
/** How the input begins, on one line. */
export const start = (t: T) => t.input.slice(0, 90).trim().replace(/\n/g, " / ");
/** A few words for what a test is, as plain text: what its script says, or else how its input begins. */
export const about = (t: T) => says(t) || start(t) || "nothing in it yet";

export type Bench = ReturnType<typeof useBench>;

/** Every test of the set and all that can be done to it, in this tab alone. */
export function useBench(scene: Scene) {
  const [tests, setTests] = useState(MAKE[scene]);
  const [at, setAt] = useState("t1");
  const [running, setRunning] = useState<ReadonlySet<string>>(new Set());
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const [edited, setEdited] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const ordered = [...tests.filter((t) => t.sample), ...tests.filter((t) => !t.sample)];
  let s = 0;
  let n = 0;
  const names = new Map(ordered.map((t) => [t.id, t.sample ? `S${++s}` : `${++n}`]));
  const i = Math.max(0, ordered.findIndex((t) => t.id === at));
  const open: T | undefined = ordered[i];

  const patch = (id: string, p: Partial<T>) => {
    setEdited(true);
    const outcome = ["input", "code", "seed", "origin", "lang", "answer", "expected"].some((k) => k in p);
    setTests((all) => all.map((t) => {
      if (t.id !== id) return t;
      const next = { ...t, ...p };
      if (next.origin === "script" && p.origin && !next.code.trim()) next.code = program("", { t: 100, n: 10 });
      if ("input" in p) next.inputBytes = next.input.length;
      if (!outcome) return next;
      return isEmpty(next) ? { ...next, look: "empty", said: "" } : { ...next, look: "waiting", said: t.ms ? "changed" : "not run" };
    }));
  };

  const run = useCallback((ids: string[]) => {
    setRunning((was) => new Set([...was, ...ids]));
    ids.forEach((id, k) => {
      timers.current.push(setTimeout(() => {
        setRunning((was) => new Set([...was].filter((x) => x !== id)));
        setTests((all) => all.map((t) => (t.id === id ? settle(t) : t)));
      }, 900 + k * Math.min(160, 2400 / ids.length)));
    });
  }, []);

  const add = (origin: T["origin"] = "typed", from?: T) => {
    const id = newId();
    const made: T = from
      ? { ...from, id, sample: false, look: isEmpty(from) ? "empty" : "waiting", said: "not run", seed: "" }
      : { ...BLANK, id, origin, code: origin === "script" ? program("", { t: 100, n: 10 }) : "", look: origin === "script" ? "waiting" : "empty", said: origin === "script" ? "not run" : "" };
    setEdited(true);
    setTests((all) => {
      const after = from ? all.indexOf(from) + 1 : all.length;
      return [...all.slice(0, after), made, ...all.slice(after)];
    });
    setAt(id);
    return id;
  };

  const remove = (ids: string[]) => {
    const stays = (t: T) => !ids.includes(t.id);
    setEdited(true);
    setTests((all) => all.filter(stays));
    setMarked(new Set());
    if (ids.includes(at)) setAt((ordered.slice(i).find(stays) ?? ordered.slice(0, i).findLast(stays))?.id ?? "");
  };

  const mark = (id: string) =>
    setMarked((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const bad = ordered.filter((t) => t.look === "wrong" || t.look === "stopped");
  return {
    tests: ordered, open, at: open?.id ?? "", i, running, marked, edited, bad,
    passed: ordered.filter((t) => t.look === "right").length,
    undone: ordered.filter((t) => t.look === "waiting" || t.look === "empty"),
    slowest: Math.max(0, ...ordered.map((t) => t.ms)),
    name: (t: T) => names.get(t.id)!,
    pick: setAt,
    step: (by: number) => ordered[i + by] && setAt(ordered[i + by].id),
    patch, run, add, remove, mark,
    unmark: () => setMarked(new Set()),
    runAll: () => run(ordered.filter((t) => !isEmpty(t)).map((t) => t.id)),
    published: () => setEdited(false),
  };
}

/** What a run makes of a test. One that was wrong stays so until something about it is changed. */
function settle(t: T): T {
  if (isEmpty(t)) return { ...t, look: "empty", said: "" };
  if (t.look !== "waiting") return t;
  const seed = Number(t.seed) || t.code.length + t.input.length;
  const made = t.origin === "script" && !t.inputBytes ? file({ t: 100, n: 10 }, seed) : { text: t.input, bytes: t.inputBytes };
  const out = t.output ? { text: t.output, bytes: t.outputBytes } : answers(Number(made.text.split("\n")[0]) || 1, seed);
  return { ...t, input: made.text, inputBytes: made.bytes, output: out.text, outputBytes: out.bytes, look: "right", said: "", ms: t.ms && t.ms < LIMIT_MS ? t.ms : 12 + (seed % 60) };
}

/** How a test stands, in a word or two. */
export const word = (t: T, running: boolean) =>
  running ? "running" : { right: `${t.ms} ms`, wrong: "wrong answer", stopped: "over time", waiting: t.said, empty: "no input" }[t.look];
