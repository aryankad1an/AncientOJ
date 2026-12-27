"use client";

import { AddRow, BarButton, Block, ConfirmButton, FormRow, SectionBar, Segmented, SelectField, TextField } from "../../ui";
import { CodeField } from "../CodeField";
import { Verify } from "../Verify";
import { patchProject, type Project } from "@/lib/projects";
import {
  ALPHABETS,
  FIELDS,
  field,
  formatPreview,
  fieldDesc,
  fieldHint,
  repeatAt,
  validatorFrame,
  validatorGets,
  verifyFormat,
  type Field,
  type FieldKind,
} from "@/lib/labs";

const KINDS = FIELDS.map((f) => f.id);
const KIND_LABELS = Object.fromEntries(FIELDS.map((f) => [f.id, f.label]));
const KIND_DESCS = Object.fromEntries(FIELDS.map((f) => [f.id, fieldDesc(f.id)]));
const ALPHABET_IDS = ALPHABETS.map((a) => a.id);
const ALPHABET_LABELS = Object.fromEntries(ALPHABETS.map((a) => [a.id, a.label]));

const SWITCH = ["off", "on"] as const;

/** The shape of an input file, and the validator that enforces what the shape cannot say. All optional. */
export function FormatTab({ project }: { project: Project }) {
  const { format, validator } = project;
  const issues = verifyFormat(format);
  const at = repeatAt(format);
  const preview = formatPreview(format);

  const setFormat = (next: Field[]) => patchProject(project.id, { format: next });
  const setValidator = (patch: Partial<Project["validator"]>) =>
    patchProject(project.id, { validator: { ...validator, ...patch } });
  const edit = (id: string, patch: Partial<Field>) =>
    setFormat(format.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  const move = (from: number, by: -1 | 1) => {
    const to = from + by;
    if (to < 0 || to >= format.length) return;
    const next = [...format];
    [next[from], next[to]] = [next[to], next[from]];
    setFormat(next);
  };

  return (
    <>
      <SectionBar
        label="Input validation"
        meta={
          format.length === 0
            ? "optional — nothing declared"
            : at === -1
              ? `${format.length} ${format.length === 1 ? "line" : "lines"} · one test case per file`
              : `${format.length} lines · many test cases per file`
        }
      />

      <div className="cwk">
        <div className="cwk__main">
          {format.length > 0 && (
            <div className="dfn__rows">
              {format.map((f, i) => (
                <div
                  key={f.id}
                  className="dfn__row dfn__row--f"
                  data-repeat={f.kind === "repeat" || undefined}
                  data-inside={(at !== -1 && i > at) || undefined}
                >
                  <span className="mono dim dfn__n">{String(i + 1).padStart(2, "0")}</span>

                  <FormRow label="line holds" as="group">
                    <SelectField
                      value={f.kind}
                      options={KINDS}
                      labels={KIND_LABELS}
                      descs={KIND_DESCS}
                      allowNone={false}
                      width={300}
                      onChange={(v) => edit(f.id, { kind: v as FieldKind })}
                    />
                  </FormRow>

                  <span className="dfn__args">
                    {f.kind === "ints" && (
                      <FormRow label="named">
                        <TextField
                          value={f.names}
                          onChange={(v) => edit(f.id, { names: v })}
                          variant="mono"
                          placeholder="n m"
                        />
                      </FormRow>
                    )}

                    {(f.kind === "array" || f.kind === "matrix" || f.kind === "string") && (
                      <FormRow label={f.kind === "matrix" ? "rows" : "length"}>
                        <TextField
                          value={f.count}
                          onChange={(v) => edit(f.id, { count: v })}
                          variant="mono"
                          placeholder="n"
                        />
                      </FormRow>
                    )}

                    {f.kind === "sized" && (
                      <FormRow label="the count is called">
                        <TextField
                          value={f.count}
                          onChange={(v) => edit(f.id, { count: v })}
                          variant="mono"
                          placeholder="k"
                        />
                      </FormRow>
                    )}

                    {f.kind === "matrix" && (
                      <FormRow label="columns">
                        <TextField
                          value={f.cols}
                          onChange={(v) => edit(f.id, { cols: v })}
                          variant="mono"
                          placeholder="m"
                        />
                      </FormRow>
                    )}

                    {(f.kind === "array" || f.kind === "matrix" || f.kind === "sized") && (
                      <FormRow label="elements called">
                        <TextField
                          value={f.of}
                          onChange={(v) => edit(f.id, { of: v })}
                          variant="mono"
                          placeholder={f.kind === "matrix" ? "a[i][j]" : "a[i]"}
                        />
                      </FormRow>
                    )}

                    {f.kind === "string" && (
                      <FormRow label="alphabet" as="group">
                        <SelectField
                          value={f.alphabet}
                          options={ALPHABET_IDS}
                          labels={ALPHABET_LABELS}
                          allowNone={false}
                          onChange={(v) => edit(f.id, { alphabet: v })}
                        />
                      </FormRow>
                    )}

                    {f.kind === "repeat" && (
                      <FormRow label="how many times">
                        <TextField
                          value={f.count}
                          onChange={(v) => edit(f.id, { count: v })}
                          variant="mono"
                          placeholder="t"
                        />
                      </FormRow>
                    )}

                  </span>

                  <span className="dfn__act">
                    <BarButton onClick={() => move(i, -1)} disabled={i === 0 && "this is the first line already"} title="move this line up">
                      <span aria-hidden>↑</span>
                      <span className="sr-only">move line {i + 1} up</span>
                    </BarButton>
                    <BarButton
                      onClick={() => move(i, 1)}
                      disabled={i === format.length - 1 && "this is the last line already"}
                      title="move this line down"
                    >
                      <span aria-hidden>↓</span>
                      <span className="sr-only">move line {i + 1} down</span>
                    </BarButton>
                    <ConfirmButton
                      onConfirm={() => setFormat(format.filter((x) => x.id !== f.id))}
                      title={`remove line ${i + 1}`}
                      question="Remove this line?"
                      detail={`Line ${i + 1} of the input format.`}
                    />
                  </span>

                  <p className="mono dim plain dfn__map">{fieldHint(f.kind)}</p>
                </div>
              ))}
            </div>
          )}

          <AddRow onClick={() => setFormat([...format, field()])}>
            {format.length === 0 ? "declare the first line" : "add another line"}
          </AddRow>

          {format.length === 0 ? (
            <p className="mono dim plain dfn__empty">
              No format declared, and none is required.
            </p>
          ) : (
            <Verify label="format verifier" issues={issues} />
          )}
        </div>

        <aside className="cwk__side" aria-label="What a file looks like">
          <div className="cwk__stick">
            <span className="mono dim">what a file looks like</span>
            {preview.length > 0 ? (
              <div className="shape">
                {preview.map((l, i) => (
                  <p key={i} className="shape__l" data-in={l.inBlock || undefined}>
                    <span className="mono plain shape__t">{l.text || "⏎"}</span>
                    {l.note && <span className="mono dim plain shape__n">{l.note}</span>}
                  </p>
                ))}
              </div>
            ) : (
              <p className="mono dim plain">
                Nothing declared.
              </p>
            )}
          </div>
        </aside>
      </div>

      <SectionBar
        label="Custom test validator"
        meta={validator.on ? validator.lang : "off"}
        actions={
          <Segmented
            options={SWITCH}
            value={validator.on ? "on" : "off"}
            onChange={(v) => setValidator({ on: v === "on" })}
          />
        }
      />
      <Block>
        {validator.on ? (
          <CodeField
            label="Custom test validator"
            hint={validatorGets(format)}
            kind="validator"
            lang={validator.lang}
            code={validator.code}
            slot={`${project.id}:validator`}
            frame={validatorFrame(validator.lang, format)}
            onChange={setValidator}
          />
        ) : (
          <p className="mono dim plain ck__note">
            Off. The format above is still checked.
          </p>
        )}
      </Block>
    </>
  );
}
