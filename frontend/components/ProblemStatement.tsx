import {
  Block,
  CodePane,
  DefList,
  Constraints,
  LabelledSection,
  RichLine,
  RichText,
} from "./ui";
import { ProblemHead } from "./ProblemHead";
import { ms, type FullProblem } from "@/lib/content";

/** The problem as it reads without an editor: a head, then a ledger of sections. */
export function ProblemStatement({ problem }: { problem: FullProblem }) {
  return (
    <article className="pst">
      <Block>
        <ProblemHead problem={problem} />
      </Block>

      <LabelledSection label="Statement">
        <RichText blocks={problem.statement} />
      </LabelledSection>

      <LabelledSection label="Input">
        <RichText blocks={problem.input} />
      </LabelledSection>

      <LabelledSection label="Output">
        <RichText blocks={problem.output} />
      </LabelledSection>

      <LabelledSection label="Constraints" meta={problem.constraints.length}>
        <Constraints lines={problem.constraints} />
        <DefList termWidth={150} rows={[
          ["Time limit", ms(problem.limits.timeMs)],
          ["Memory limit", `${problem.limits.memoryMb} MB`],
        ]} />
      </LabelledSection>

      <LabelledSection label="Samples" meta={problem.samples.length}>
        <div className="samples">
          {problem.samples.map((s) => (
            <div key={s.id} className="sample">
              <div className="sample__io">
                <CodePane label={`input ${s.id}`} text={s.input} numbered />
                <CodePane label={`output ${s.id}`} text={s.output} numbered />
              </div>
              {s.note && <p className="sample__note dim">{s.note}</p>}
            </div>
          ))}
        </div>
      </LabelledSection>

      {problem.notes && (
        <LabelledSection label="Notes">
          <RichText blocks={problem.notes} />
        </LabelledSection>
      )}

      {/* an archive that does not say where a problem came from is not an archive */}
      <LabelledSection label="Source">
        <p className="psrc">
          <RichLine spans={problem.origin} />
        </p>
      </LabelledSection>
    </article>
  );
}
