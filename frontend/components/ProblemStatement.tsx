import { Block, Constraints, DataPane, LabelledSection, RichLine, RichText, TextButton } from "./ui";
import { ProblemHead } from "./ProblemHead";
import { JUDGE, type FullProblem } from "@/lib/content";
import { spans } from "@/lib/markdown";

/** What of the statement section an edit goes to. */
export type Piece = "statement" | "input" | "output" | "notes" | "constraints";

/** The problem as it reads without an editor: a head, then a ledger of sections. */
export function ProblemStatement({
  problem,
  onEdit,
}: {
  problem: FullProblem;
  onEdit?: (section: string, piece?: Piece) => void;
}) {
  const edit = (section: string, piece?: Piece) =>
    onEdit && (
      <TextButton onClick={() => onEdit(section, piece)}>
        edit <span className="sr-only">{piece ?? section}</span>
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

      {/* a problem from Labs says them in its input format, unless it is an older one */}
      {problem.constraints.length > 0 && (
        <LabelledSection
          label="Constraints"
          meta={
            <>
              {problem.constraints.length} {edit("statement", "constraints")}
            </>
          }
        >
          <Constraints lines={problem.constraints} />
        </LabelledSection>
      )}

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
              <div className="sample__io">
                <DataPane at="sample" label={`input ${i + 1}`} text={s.input} limit={JUDGE.sampleBytes} />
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
