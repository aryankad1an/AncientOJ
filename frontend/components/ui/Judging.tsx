"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { verdictLabel, type VerdictCode } from "@/lib/content";
import { tip } from "./Tip";

/** Past this many, the tests are drawn as one unbroken strip. */
const MANY = 48;

/**
 * Work at the judge. Tests not run yet are a tape going by; once the judge has
 * it, each test has a cell: the ones done have their verdict stamped on, and
 * the signal runs round in the one under way. Every cell that fills is one the
 * judge has told of. Nothing here guesses.
 */
export function Judging({ label, tests, verdicts, waiting = false }: {
  /** what is going on, in a few words */
  label: string;
  /** how many tests there are, once that is known */
  tests?: number;
  /** those of the tests done, in order; not given until the judge has begun */
  verdicts?: VerdictCode[];
  /** it is in line behind others */
  waiting?: boolean;
}) {
  const done = verdicts?.length ?? 0;
  const known = !!tests && !waiting;
  // several can be told of at once: they land one after another, not all together
  const [seen, see] = useState({ done, from: 0 });
  if (seen.done !== done) see({ done, from: Math.min(seen.done, done) });

  return (
    <div className="jdg" data-waiting={waiting || undefined}>
      <p className="jdg__head">
        <svg className="jdg__mark" viewBox="0 0 48 48" aria-hidden focusable="false">
          <path className="load__e" d="M24 13 L37 35 L11 35 Z" pathLength={100} />
          <path className="load__trail" d="M24 13 L37 35 L11 35 Z" pathLength={100} />
          <circle className="load__n load__n--a" cx="24" cy="13" r="4" />
          <circle className="load__n load__n--b" cx="37" cy="35" r="4" />
          <circle className="load__n load__n--c" cx="11" cy="35" r="4" />
        </svg>
        <span className="jdg__label">{label}</span>
        {known && verdicts && <span key={done} className="jdg__count mono">{done} of {tests}</span>}
        <Elapsed />
      </p>
      {known ? (
        <span className="jdg__cells" data-many={tests > MANY || undefined} role="progressbar" aria-label="Tests judged"
          aria-valuemin={0} aria-valuemax={tests} aria-valuenow={done}>
          {Array.from({ length: tests }, (_, i) => {
            const verdict = verdicts?.[i];
            const beat = i < done ? Math.max(0, i - seen.from) : i;
            return (
              <span key={i} className="jdg__cell" {...tip(verdict && `Test ${i + 1}: ${verdictLabel(verdict)}`)}
                data-tone={verdict && (verdict === "AC" ? "ok" : verdict === "EX" || verdict === "SK" ? "wait" : "bad")}
                data-now={i === done || undefined} style={{ "--beat": Math.min(beat, 24) } as CSSProperties} />
            );
          })}
        </span>
      ) : (
        <span className="jdg__tape" aria-hidden />
      )}
    </div>
  );
}

/** How long it has been on the screen, said once it is long enough to wonder. */
function Elapsed() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const from = Date.now();
    const timer = setInterval(() => setS(Math.floor((Date.now() - from) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  if (s < 2) return null;
  return <span className="jdg__time mono dim" aria-hidden>{s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`}</span>;
}
