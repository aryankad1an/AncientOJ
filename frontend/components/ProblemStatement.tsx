// TBD in other phases: Problemset. No page uses this yet; it is kept for when the section is built.
import {
  Block,
  CodePane,
  Constraints,
  RichLine,
  RichText,
  SectionBar,
} from "./ui";
import { ProblemHead } from "./ProblemHead";
import { type FullProblem } from "@/lib/content";

/** The problem as it reads without an editor. */
export function ProblemStatement({ problem }: { problem: FullProblem }) {
  return (
    <article>
      <Block>
        <ProblemHead problem={problem} />
      </Block>

      <SectionBar label="Statement" />
      <Block>
        <RichText blocks={problem.statement} />
      </Block>

      <SectionBar label="Input" />
      <Block>
        <RichText blocks={problem.input} />
      </Block>

      <SectionBar label="Output" />
      <Block>
        <RichText blocks={problem.output} />
      </Block>

      <SectionBar label="Constraints" meta={`${problem.constraints.length}`} />
      <Block>
        <Constraints lines={problem.constraints} />
      </Block>

      <SectionBar label="Samples" meta={`${problem.samples.length}`} />
      <Block>
        <div className="samples">
          {problem.samples.map((s) => (
            <div key={s.id} className="sample">
              <div className="sample__io">
                <CodePane label={`input ${s.id}`} text={s.input} />
                <CodePane label={`output ${s.id}`} text={s.output} />
              </div>
              {s.note && <p className="sample__note dim">{s.note}</p>}
            </div>
          ))}
        </div>
      </Block>

      {problem.notes && (
        <>
          <SectionBar label="Notes" />
          <Block>
            <RichText blocks={problem.notes} />
          </Block>
        </>
      )}

      {/* an archive that does not say where a problem came from is not an archive */}
      <SectionBar label="Source" />
      <Block>
        <p className="psrc">
          <RichLine spans={problem.origin} />
        </p>
      </Block>
    </article>
  );
}
