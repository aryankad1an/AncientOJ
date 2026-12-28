import type { ReactNode } from "react";
import { DataPane, VerdictMark } from "../ui";
import type { Ready, Try } from "@/lib/labs";

/** One file, what is said of it, and why. */
function Said({ mark, text, why }: Try & { mark: ReactNode }) {
  return (
    <li>
      {mark}
      <pre className="mono tries__out">{text || <span className="dim">(nothing)</span>}</pre>
      <span className="mono dim plain">{why}</span>
    </li>
  );
}

/** What a checker says of a few outputs of one test: the input, what is expected, and a verdict on each. */
export function Tries({ of }: { of: NonNullable<Ready["tries"]> }) {
  return (
    <div className="tries">
      <div className="tries__test">
        <DataPane label="input" text={of.input} />
        <DataPane label="expected output" text={of.expected} />
      </div>
      <ul className="tries__rows" aria-label="What a submission may print">
        {of.right.map((t) => <Said key={t.text} mark={<VerdictMark code="AC" />} {...t} />)}
        {of.wrong.map((t) => <Said key={t.text} mark={<VerdictMark code="WA" />} {...t} />)}
      </ul>
    </div>
  );
}

/** What a validator returns for a few tests. */
export function Reads({ of }: { of: NonNullable<Ready["reads"]> }) {
  const mark = (ok: boolean) => <span className="mono plain bld tries__say" data-ok={ok}>{String(ok)}</span>;
  return (
    <div className="tries">
      <ul className="tries__rows" aria-label="Tests, and whether they are valid">
        {of.right.map((t) => <Said key={t.text} mark={mark(true)} {...t} />)}
        {of.wrong.map((t) => <Said key={t.text} mark={mark(false)} {...t} />)}
      </ul>
    </div>
  );
}
