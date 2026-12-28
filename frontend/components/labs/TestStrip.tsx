"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { Sweep, spot, tip } from "../ui";
import { size } from "@/lib/bytes";
import { languageById } from "@/lib/content";
import { testLine, type Test } from "@/lib/labs";
import { testState, type TestBuild } from "@/lib/projects";

/** A test as the section lists it, with what the last build made of it. */
export type Listed = {
  test: Test;
  /** S1 for a sample, T1 for any other */
  name: string;
  build: TestBuild | undefined;
  /** a build that includes this test is running */
  building: boolean;
  /** why the last build stopped before this test had a result, where it did */
  failed: string;
};

/** How a test stands: what its square is drawn as, what that means, and the word after its name. */
const LOOKS = {
  busy: ["running", "…"],
  none: ["no input", "no in"],
  waiting: ["no output yet", "no out"],
  stopped: ["no output", "err"],
  wrong: ["wrong answer: the checker returned false", "WA"],
  right: ["correct answer: the checker returned true", "✓"],
} as const;

function lookOf({ test, build, building, failed }: Listed): keyof typeof LOOKS {
  if (building) return "busy";
  if (test.origin !== "script" && !test.input.trim()) return "none";
  if (failed) return "stopped";
  const state = testState(build);
  // a script has no input until a run has it print one
  if (state === "waiting") return test.origin === "script" && !build?.inputBytes ? "none" : "waiting";
  if (state === "passed") return "right";
  return build!.valid === false ? "none" : build!.verdict === "WA" ? "wrong" : "stopped";
}

/** What the square itself does not say, in a few words: a script's language, and the start of its input. */
function about({ test, build }: Listed) {
  const script = test.origin === "script";
  const line = testLine(script ? (build?.input ?? "") : test.input);
  return [
    script && languageById(test.lang).label,
    script && !!build?.inputBytes && size(build.inputBytes),
    line.length > 28 ? `${line.slice(0, 28)}…` : line,
  ].filter(Boolean).join(" · ");
}

/** where a click is part of the selecting: the tests, what can be done with them, and "select" itself */
const OURS = ".tstrip__group, .tpicks, .tstrip__end [aria-pressed]";

/** how much of the next square shows past the open one, so that the strip says it goes on */
const PEEK = 40;

/** How far to scroll for `from`–`to` to stand clear of the edges `lo` and `hi`. */
const past = (from: number, to: number, lo: number, hi: number) =>
  from < lo + PEEK ? from - lo - PEEK : to > hi - PEEK ? to - hi + PEEK : 0;

/**
 * Every test as a square, in a column that scrolls by itself, the samples apart
 * from the rest. It is one stop for Tab; the arrows go from test to test. With
 * Cmd or Ctrl a click selects a test in place of opening it, with Shift all up
 * to it, and from then on every click does until the selecting is done, as it
 * is by Escape, or by a click on anything else.
 */
export function TestStrip({ tests, at, onPick, picked, onMark, onMarkAll, onMarkDone, beside, actions, end }: {
  /** in the order they stand in, samples first */
  tests: Listed[];
  /** the open test's id */
  at: string;
  onPick: (id: string) => void;
  /** the tests selected to do something with at once; null while none are being selected */
  picked: ReadonlySet<string> | null;
  /** selects a test, or lets it go; as a `range`, every one from the last selected to it */
  onMark: (id: string, range: boolean) => void;
  onMarkAll: () => void;
  /** ends the selecting; `away` where a click elsewhere did, which has its own place for the focus */
  onMarkDone: (away?: boolean) => void;
  /** what can be done with the selected ones, shown right beside this one of them; "" while there is none */
  beside: string;
  actions: ReactNode;
  /** what stands right under the last test, in view however far the strip is scrolled */
  end: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);

  /* the open test is kept in view, by moving the strip and never the page: as it opens,
     and again whenever the strip changes size */
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const reveal = () => {
      const square = el.querySelector("[aria-current]");
      if (!square) return;
      const a = el.getBoundingClientRect();
      const b = square.getBoundingClientRect();
      el.scrollTop += past(b.top, b.bottom, a.top, a.bottom);
      el.scrollLeft += past(b.left, b.right, a.left, a.right);
    };
    reveal();
    const ro = new ResizeObserver(reveal);
    ro.observe(el);
    return () => ro.disconnect();
  }, [at]);

  /* the actions follow their test as the strip scrolls, and stop at its ends */
  const selecting = !!picked && tests.length > 0;
  useLayoutEffect(() => {
    const el = box.current;
    const strip = el?.parentElement;
    if (!selecting || !el || !strip) return;
    const place = () => {
      const near = beside ? [...el.querySelectorAll<HTMLElement>(".tsq")].find((x) => x.dataset.id === beside) : strip.querySelector(".tstrip__end [aria-pressed]");
      if (!near) return;
      const [a, b, s] = [el, near, strip].map((x) => x.getBoundingClientRect());
      const within = (at: number, lo: number, hi: number) => (beside ? Math.min(Math.max(at, lo + 20), hi - 20) : at);
      const flat = getComputedStyle(el).display === "flex";
      const at = flat ? within((b.left + b.right) / 2, a.left, a.right) - s.left : within((b.top + b.bottom) / 2, a.top, a.bottom) - s.top;
      strip.style.setProperty("--at", `${at}px`);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(strip);
    el.addEventListener("scroll", place, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", place);
    };
  }, [selecting, beside, tests.length]);

  /* a click anywhere else ends the selecting, and still does what it was for. A press that began
     on a test or its actions and slid off them is no such click, nor is one on a scrollbar */
  const away = useEffectEvent(() => onMarkDone(true));
  useEffect(() => {
    if (!selecting) return;
    const ours = (e: Event) => e.target instanceof Element && !!e.target.closest(OURS);
    let began = false;
    const press = (e: Event) => { began = ours(e); };
    const click = (e: MouseEvent) => {
      // a key's click has no press before it
      if (!ours(e) && !(began && e.detail)) away();
    };
    // on the way down, before what was clicked can be taken off the page
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("click", click, true);
    return () => {
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("click", click, true);
    };
  }, [selecting]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && picked) return onMarkDone();
    if (e.key.toLowerCase() === "a" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      return onMarkAll();
    }
    const i = tests.findIndex((p) => p.test.id === at);
    const to = { ArrowUp: i - 1, ArrowLeft: i - 1, ArrowDown: i + 1, ArrowRight: i + 1, Home: 0, End: tests.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    if (!tests[to]) return;
    onPick(tests[to].test.id);
    box.current?.querySelectorAll<HTMLElement>(".tsq")[to]?.focus({ preventScroll: true });
  };

  const group = (label: string, list: Listed[]) =>
    list.length > 0 && (
      <div className="tstrip__group" role="group" aria-label={label}>
        {list.map((p) => {
          const { id, origin } = p.test;
          const look = lookOf(p);
          return (
            <button
              key={id}
              type="button"
              className="tsq mono"
              data-id={id}
              data-look={look}
              data-script={origin === "script" || undefined}
              aria-current={id === at || undefined}
              aria-pressed={picked ? picked.has(id) : undefined}
              aria-label={`${p.name}, ${LOOKS[look][0]}`}
              tabIndex={id === at ? 0 : -1}
              onClick={(e) => (picked || e.metaKey || e.ctrlKey || e.shiftKey ? onMark(id, e.shiftKey) : onPick(id))}
              {...tip(about(p), true)}
            >
              <span>{p.name}</span>
              <span className="tsq__tag">{(look === "stopped" && !p.failed && p.build?.verdict) || LOOKS[look][1]}</span>
              {look === "busy" && <Sweep beat={tests.indexOf(p)} />}
            </button>
          );
        })}
      </div>
    );

  return (
    <div className="tstrip">
      <div className="tstrip__list" ref={box} onKeyDown={onKeyDown} {...spot(tests.length > 1 && "test-strip")}>
        {group("Samples", tests.filter((p) => p.test.sample))}
        {group("Tests", tests.filter((p) => !p.test.sample))}
      </div>
      {selecting && (
        <div className="tpicks" role="group" aria-label="Selected tests" data-none={!beside || undefined}
          onKeyDown={(e) => e.key === "Escape" && !e.defaultPrevented && onMarkDone()}>
          {actions}
        </div>
      )}
      <div className="tstrip__end">{end}</div>
    </div>
  );
}
