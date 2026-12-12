// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
import type { Issue } from "@/lib/labs";

/** What a verifier found: clean, or one line per thing to fix. */
export function Verify({ issues, label }: { issues: Issue[]; label: string }) {
  return (
    <section className="vfy" data-bad={issues.length > 0 || undefined} aria-label={label}>
      <span className="mono vfy__head">
        {issues.length === 0 ? "verified" : `${issues.length} to fix`}
      </span>
      {issues.length > 0 && (
        <ul className="vfy__list">
          {issues.map((i, n) => (
            <li key={`${i.where}-${n}`} className="mono plain vfy__line">
              <span className="acc vfy__where">{i.where}</span>
              {i.text}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
