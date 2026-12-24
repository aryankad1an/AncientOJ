import { firstLine } from "@/lib/firstline";
import type { Issue } from "@/lib/labs";

/**
 * What a verifier found: clean, or one line per thing to fix. With `onPick`,
 * a line is a way to the place it names.
 */
export function Verify<T extends Issue>({
  issues,
  label,
  head,
  onPick,
}: {
  issues: T[];
  label: string;
  /** what heads the list when there is something to fix */
  head?: string;
  onPick?: (issue: T) => void;
}) {
  return (
    <section className="vfy" data-bad={issues.length > 0 || undefined} aria-label={label}>
      <span className="mono vfy__head">
        {issues.length === 0 ? "verified" : (head ?? `${issues.length} to fix`)}
      </span>
      {issues.length > 0 && (
        <ul className="vfy__list">
          {issues.map((i, n) => (
            <li key={`${i.where}-${n}`} className="mono plain vfy__line">
              {onPick ? (
                <button type="button" className="vfy__jump" onClick={() => onPick(i)}>
                  <span className="acc vfy__where">{i.where}</span>
                  <span>{firstLine(i.text)}</span>
                  <span aria-hidden>→</span>
                </button>
              ) : (
                <>
                  <span className="acc vfy__where">{i.where}</span>
                  {i.text}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
