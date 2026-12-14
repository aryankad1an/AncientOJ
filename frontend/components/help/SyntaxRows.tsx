import { Specimen } from "./Specimen";
import { byGroup, type Recipe } from "@/lib/labs";
import type { ProseMode } from "@/lib/prose";

/**
 * What can be written, as a ledger: the name of each thing in the margin, then
 * the source beside the same source rendered. Each group's heading stays at the
 * top while its rows pass under it, and names the two columns once.
 */
export function SyntaxRows({ rows, mode }: { rows: Recipe[]; mode: ProseMode }) {
  return (
    <>
      {byGroup(rows).map((g) => (
        <section className="syn__grp" key={g.group} aria-label={g.group}>
          <h2 className="mono syn__h">
            <span className="syn__name">{g.group}</span>
            <span className="dim syn__cols" aria-hidden>
              <span>you type</span>
              <span>readers see</span>
            </span>
          </h2>

          <dl className="syn__rows">
            {g.rows.map((r) => (
              <div key={r.what} className="syn__row">
                <dt className="mono dim syn__what">{r.what}</dt>
                <dd className="syn__pair">
                  <Specimen src={r.how} mode={mode} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </>
  );
}
