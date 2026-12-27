import { tip } from "./Tip";

/**
 * Says a problem is not as the problemset usually has them: published from
 * Labs and not yet looked over by an operator, or taken out of the problemset.
 * Drawn like `PinMark`, an icon on the 16px grid and the word beside it.
 */
export function ReviewMark({ kind }: { kind: "unreviewed" | "withdrawn" }) {
  const said = kind === "unreviewed"
    ? "published from Labs; an operator has not looked it over yet"
    : "taken out of the problemset: kept here, no longer judged";
  return (
    <span className={`reviewmark reviewmark--${kind} mono`} {...tip(said)}>
      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        {kind === "unreviewed"
          ? <><circle cx="8" cy="8" r="5.75" strokeDasharray="2.4 2" /><path d="M8 5.25V8l1.75 1.25" /></>
          : <><circle cx="8" cy="8" r="5.75" /><path d="M4 12 12 4" /></>}
      </svg>
      <span>{kind}</span>
    </span>
  );
}
