import { Glyph } from "./Glyph";
import { tip } from "./Tip";

const KINDS = {
  waiting: ["waiting", "only its setters and admins see it until it is approved"],
  newer: ["new version", "a newer version waits for approval; the problemset keeps this one until then"],
  withdrawn: ["withdrawn", "taken out of the problemset: kept here, no longer judged"],
};

/**
 * Says a problem is not as the problemset usually has them: it waits for an
 * operator to approve it, or a newer version of it does, or it was taken out.
 * An icon, and the word beside it.
 */
export function ReviewMark({ kind }: { kind: keyof typeof KINDS }) {
  const [word, said] = KINDS[kind];
  return (
    <span className={`reviewmark reviewmark--${kind} mono`} {...tip(said)}>
      <Glyph size={13} weight={1.5} round>
        {kind === "withdrawn"
          ? <><circle cx="8" cy="8" r="5.75" /><path d="M4 12 12 4" /></>
          : <><circle cx="8" cy="8" r="5.75" strokeDasharray="2.4 2" /><path d="M8 5.25V8l1.75 1.25" /></>}
      </Glyph>
      <span>{word}</span>
    </span>
  );
}
