"use client";

import { RichText } from "../ui";
import { SYNTAX, byGroup, sampleResolve } from "@/lib/labs";
import { parseProse, type ProseMode } from "@/lib/prose";

/**
 * What can be written in a statement: every row is the source next to the same
 * source rendered, through the parser and the renderer a published problem
 * uses. Maths is not a separate table — it is written inside a statement, so it
 * is listed with everything else that goes there.
 */
export function SyntaxRows({ mode }: { mode: ProseMode }) {
  return (
    <>
      {byGroup(SYNTAX[mode] ?? []).map((g) => (
        <section className="syn__grp" key={g.group} aria-label={g.group}>
          <h2 className="mono syn__h">{g.group}</h2>

          <dl className="syn__rows">
            {g.rows.map((r) => (
              <div key={r.what} className="syn__row">
                <dt className="mono dim syn__what">{r.what}</dt>
                <dd className="syn__src">
                  <pre className="mono">{r.how}</pre>
                </dd>
                <dd className="syn__out">
                  <RichText blocks={parseProse(r.how, mode, sampleResolve)} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </>
  );
}
