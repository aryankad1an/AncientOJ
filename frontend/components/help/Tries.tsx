import { DataPane, VerdictMark } from "../ui";
import type { Ready, Try } from "@/lib/labs";

/** One output, what is said of it, and why. */
function Said({ code, text, why }: Try & { code: "AC" | "WA" }) {
  return (
    <li>
      <VerdictMark code={code} />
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
        {of.right.map((t) => <Said key={t.text} code="AC" {...t} />)}
        {of.wrong.map((t) => <Said key={t.text} code="WA" {...t} />)}
      </ul>
    </div>
  );
}
