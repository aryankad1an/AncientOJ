"use client";

import {
  AddRow,
  ConfirmButton,
  Constraints,
  FormRow,
  Grip,
  SectionBar,
  SelectField,
  Spot,
  TextField,
  spot,
  useReadOnly,
  useReorder,
} from "../../ui";
import { Group } from "../Group";
import { Verify } from "../Verify";
import { patchProject, type Project } from "@/lib/projects";
import {
  bound,
  boundMap,
  constraintLines,
  fact,
  sumRule,
  verifyBounds,
  verifyFacts,
  verifySums,
  type Bound,
  type Fact,
  type SumRule,
} from "@/lib/labs";

/** The constraint builder, beside the lines it prints. Ranges are numbers, not notation. */
export function ConstraintsTab({ project }: { project: Project }) {
  const { bounds, sums, facts } = project;
  const locked = useReadOnly();
  const names = Array.from(boundMap(bounds).keys());
  const ranges = verifyBounds(bounds);
  const sumIssues = verifySums(sums, bounds);
  const factIssues = verifyFacts(facts);
  const count = ranges.length + sumIssues.length + factIssues.length;
  const lines = constraintLines(bounds, sums, facts);

  const patch = (p: Partial<Project>) => patchProject(project.id, p);
  const setBounds = (next: Bound[]) => patch({ bounds: next });
  const setSums = (next: SumRule[]) => patch({ sums: next });
  const setFacts = (next: Fact[]) => patch({ facts: next });

  /** An order is the setter's, so every ledger here can be put in one. */
  const reorder = <T,>(list: T[], from: number, to: number) => {
    const next = [...list];
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
  };

  const boundDrag = useReorder(bounds.length, (f, t) => setBounds(reorder(bounds, f, t)));
  const factDrag = useReorder(facts.length, (f, t) => setFacts(reorder(facts, f, t)));
  const sumDrag = useReorder(sums.length, (f, t) => setSums(reorder(sums, f, t)));

  const editBound = (id: string, p: Partial<Bound>) =>
    setBounds(bounds.map((b) => (b.id === id ? { ...b, ...p } : b)));
  const editSum = (id: string, p: Partial<SumRule>) =>
    setSums(sums.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const editFact = (id: string, p: Partial<Fact>) =>
    setFacts(facts.map((f) => (f.id === id ? { ...f, ...p } : f)));

  return (
    <>
      <SectionBar
        label="Constraints"
        meta={
          count ? (
            <span className="acc">{count} to fix</span>
          ) : (
            `${lines.length} ${lines.length === 1 ? "line" : "lines"} · verified`
          )
        }
      />

      <div className="cols" data-cols="rail">
        <div className="cols__c">
          <Group
            label="Ranges"
            note="Give each quantity a name and inclusive lower and upper bounds."
            count={bounds.length}
          >
            <div className="dfn__rows">
              {bounds.map((b, i) => (
                <div key={b.id} className="dfn__row" {...boundDrag.row(i)}>
                  <span className="dfn__lead">
                    <Grip {...boundDrag.grip(i, `Range ${i + 1}`)} {...spot(bounds.length > 1 && "reorder")} />
                    <span className="mono dim dfn__n">{String(i + 1).padStart(2, "0")}</span>
                  </span>

                  <FormRow label="quantity">
                    <TextField
                      value={b.name}
                      onChange={(v) => editBound(b.id, { name: v })}
                      variant="mono"
                      placeholder="n, or a[i], or a[i][j]"
                      maxLength={28}
                    />
                  </FormRow>

                  <span className="dfn__pair">
                    <FormRow label="at least">
                      <TextField
                        value={b.lo}
                        onChange={(v) => editBound(b.id, { lo: v })}
                        variant="mono"
                        placeholder="1"
                      />
                    </FormRow>

                    <FormRow label="at most">
                      <TextField
                        value={b.hi}
                        onChange={(v) => editBound(b.id, { hi: v })}
                        variant="mono"
                        placeholder="200000"
                      />
                    </FormRow>
                  </span>

                  <FormRow label="what it is">
                    <TextField
                      value={b.note}
                      onChange={(v) => editBound(b.id, { note: v })}
                      placeholder="bars in the histogram"
                    />
                  </FormRow>

                  <span className="dfn__act">
                    <ConfirmButton
                      onConfirm={() => setBounds(bounds.filter((x) => x.id !== b.id))}
                      disabled={bounds.length === 1 && "a problem declares at least one range"}
                      title={`remove ${b.name.trim() || `range ${i + 1}`}`}
                      question="Remove this range?"
                      detail={b.name.trim() || `Range ${i + 1}.`}
                    />
                  </span>
                </div>
              ))}
            </div>

            <AddRow onClick={() => setBounds([...bounds, bound()])}>add a range</AddRow>
            {ranges.length > 0 && <Verify label="Range issues" issues={ranges} />}
          </Group>

          <Group
            label="Stated facts"
            note="Optional. Describe other guarantees, such as a connected graph or a permutation."
            count={facts.length}
          >
            {facts.length > 0 && (
              <div className="dfn__rows">
                {facts.map((f, i) => (
                  <div key={f.id} className="dfn__row dfn__row--fact" {...factDrag.row(i)}>
                    <span className="dfn__lead">
                      <Grip {...factDrag.grip(i, `Fact ${i + 1}`)} />
                      <span className="mono dim dfn__n">{String(i + 1).padStart(2, "0")}</span>
                    </span>

                    <FormRow label="the solver may assume">
                      <TextField
                        value={f.text}
                        onChange={(v) => editFact(f.id, { text: v })}
                        placeholder="a is a permutation of 1 … n"
                      />
                    </FormRow>

                    <span className="dfn__act">
                      <ConfirmButton
                        onConfirm={() => setFacts(facts.filter((x) => x.id !== f.id))}
                        title={`remove fact ${i + 1}`}
                        question="Remove this fact?"
                        detail={f.text.trim() || `Fact ${i + 1}.`}
                      />
                    </span>
                  </div>
                ))}
              </div>
            )}

            <AddRow onClick={() => setFacts([...facts, fact()])}>add a fact</AddRow>
            {factIssues.length > 0 && <Verify label="Fact issues" issues={factIssues} />}
          </Group>

          <Group
            label="Sums over all test cases"
            note="Optional. Limit the total of a quantity across test cases."
            count={sums.length}
          >
            {sums.length > 0 && (
              <div className="dfn__rows">
                {sums.map((s, i) => (
                  <div key={s.id} className="dfn__row dfn__row--sum" {...sumDrag.row(i)}>
                    <span className="dfn__lead">
                      <Grip {...sumDrag.grip(i, `Sum ${i + 1}`)} />
                      <span className="mono dim dfn__n">{String(i + 1).padStart(2, "0")}</span>
                    </span>

                    <FormRow label="the sum of" as="group">
                      <SelectField
                        value={s.over}
                        options={names}
                        disabled={locked}
                        onChange={(v) => editSum(s.id, { over: v })}
                        noneLabel="choose a quantity"
                        searchLabel="find a quantity"
                        verbatim
                      />
                    </FormRow>

                    <FormRow label="does not exceed">
                      <TextField
                        value={s.limit}
                        onChange={(v) => editSum(s.id, { limit: v })}
                        variant="mono"
                        placeholder="200000"
                      />
                    </FormRow>

                    <span className="dfn__act">
                      <ConfirmButton
                        onConfirm={() => setSums(sums.filter((x) => x.id !== s.id))}
                        title={`remove the sum of ${s.over.trim() || `rule ${i + 1}`}`}
                        question="Remove this sum?"
                        detail={s.over.trim() ? `The sum of ${s.over.trim()}.` : `Sum ${i + 1}.`}
                      />
                    </span>
                  </div>
                ))}
              </div>
            )}

            <Spot name="sum-limit">
              <AddRow onClick={() => setSums([...sums, sumRule({ over: names[0] ?? "" })])}>
                add a sum over all test cases
              </AddRow>
            </Spot>

            {sumIssues.length > 0 && <Verify label="Sum issues" issues={sumIssues} />}
          </Group>
        </div>

        {/* the constraints as the problem page will set them, beside what writes them */}
        <aside className="cols__c" aria-label="As the statement prints them">
          <div className="cwk__stick">
            <span className="mono dim">Statement preview</span>
            {lines.length > 0 ? (
              <Constraints lines={lines} />
            ) : (
              <p className="mono dim plain">Nothing to print yet.</p>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
