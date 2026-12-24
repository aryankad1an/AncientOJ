import { Math } from "./Math";
import { notation } from "@/lib/math";

/** A relation is what makes a line notation; without one it is a sentence. */
const RELATION = /[≤≥<>=≠∈]|\\(le|ge|leq|geq|ne|neq|in)\b/;

/** Prose the notation carries: `\text{the sum of }`. */
const WORDS = /\\text\{([^{}]*)\}/;

/**
 * The declared ranges, as the statement prints them. Shared by the published
 * problem and the builder. Notation is typeset; the words after an em dash, and
 * a line that states no relation at all, are set as prose rather than maths.
 */
export function Constraints({ lines }: { lines: string[] }) {
  return (
    <ul className="cons">
      {lines.map((line, i) => {
        const cut = line.indexOf(" — ");
        const head = cut === -1 ? line : line.slice(0, cut);
        const note = cut === -1 ? "" : line.slice(cut + 3);

        return (
          <li key={i}>
            {RELATION.test(head) || head.includes("\\") ? (
              /* words inside the notation are set as words, so a long line wraps */
              head.split(WORDS).map((part, k) =>
                k % 2 ? <span key={k}>{part}</span> : part.trim() && <Math key={k} src={notation(part)} />,
              )
            ) : (
              <span className="cons__said">{head}</span>
            )}
            {note && <span className="cons__note">{note}</span>}
          </li>
        );
      })}
    </ul>
  );
}
