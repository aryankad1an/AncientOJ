import { Block, Constraints, DataPane, LabelledSection, RichLine, RichText, TextButton, spot } from "./ui";
import { ProblemHead } from "./ProblemHead";
import { JUDGE, type FullProblem } from "@/lib/content";
import { spans } from "@/lib/markdown";

/** The problem as it reads without an editor: a head, then a ledger of sections. */
export function ProblemStatement({
  problem,
  onEdit,
}: {
  problem: FullProblem;
  onEdit?: (section: string, field?: "input" | "output" | "notes" | "statement") => void;
}) {
  const edit = (section: string, field?: "input" | "output" | "notes" | "statement") =>
    onEdit && (
      <TextButton onClick={() => onEdit(section, field)}>
        edit <span className="sr-only">{field ?? section}</span>
      </TextButton>
    );
  return (
    <article className="pst">
      <Block>
        <ProblemHead
          problem={problem}
          edit={
            onEdit && (
              <TextButton onClick={() => onEdit("overview")}>
                edit <span className="sr-only">limits</span>
              </TextButton>
            )
          }
        />
      </Block>

      <LabelledSection label="Statement" meta={edit("statement", "statement")}>
        <RichText blocks={problem.statement} />
      </LabelledSection>

      <LabelledSection label="Input" meta={edit("statement", "input")}>
        <RichText blocks={problem.input} />
      </LabelledSection>

      <LabelledSection label="Output" meta={edit("statement", "output")}>
        <RichText blocks={problem.output} />
      </LabelledSection>

      <LabelledSection
        label="Constraints"
        meta={
          onEdit ? (
            <>
              {problem.constraints.length} {edit("constraints")}
            </>
          ) : (
            problem.constraints.length
          )
        }
      >
        <Constraints lines={problem.constraints} />
      </LabelledSection>

      <LabelledSection
        label="Samples"
        meta={
          onEdit ? (
            <>
              {problem.samples.length} {edit("tests")}
            </>
          ) : (
            problem.samples.length
          )
        }
      >
        {/* numbered as the runner numbers them; a sample's own id is internal */}
        <div className="samples">
          {problem.samples.map((s, i) => (
            <div key={s.id} className="sample">
              <div className="sample__io" {...spot("sample")}>
                <DataPane label={`input ${i + 1}`} text={s.input} limit={JUDGE.sampleBytes} />
                <DataPane label={`output ${i + 1}`} text={s.output} limit={JUDGE.sampleBytes} />
              </div>
              {s.note && (
                <p className="sample__note dim">
                  <RichLine spans={spans(s.note)} />
                </p>
              )}
            </div>
          ))}
        </div>
      </LabelledSection>

      {problem.notes && (
        <LabelledSection label="Notes" meta={edit("statement", "notes")}>
          <RichText blocks={problem.notes} />
        </LabelledSection>
      )}

      {/* an archive that does not say where a problem came from is not an archive */}
      <LabelledSection label="Source" meta={edit("overview")}>
        <p className="psrc">
          <RichLine spans={problem.origin} />
        </p>
      </LabelledSection>
    </article>
  );
}
