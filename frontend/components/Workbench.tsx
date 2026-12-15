"use client";

import { useCallback, useEffect, useState } from "react";
import { ResultsSheet } from "./ResultsSheet";
import {
  BarButton,
  CodeEditor,
  ConfirmButton,
  DropZone,
  DropZones,
  Field,
  FilterBar,
  FormRow,
  Segmented,
  SelectField,
  TextArea,
  TextButton,
  VerdictMark,
  useFileSource,
} from "./ui";
import {
  JUDGE,
  LANGUAGES,
  languageById,
  languageForFile,
  type FullProblem,
  type VerdictCode,
} from "@/lib/content";
import { JUDGED } from "@/lib/judge";
import { useJudgeRunner, useSolutionDraft } from "@/lib/solution";

export type Status = { verdict: VerdictCode | null; busy: boolean };

/** Only what the judge runs is offered. */
const OFFERED = LANGUAGES.filter((l) => JUDGED.includes(l.id));

/** The checkers the judge has; a problem with another is read, not judged. */
const CHECKED = ["exact", "tokens"];

/** What a run is fed. Submitting always uses every stored test. */
const INPUTS = ["samples", "custom"] as const;
type Input = (typeof INPUTS)[number];

/** The editor pane. Text and verdicts live in `lib/solution`; this is the controls. */
export function Workbench({
  problem,
  onStatus,
  onFileLoaded,
}: {
  problem: FullProblem;
  /** so the page bar can show the last verdict even with the pane closed */
  onStatus?: (s: Status) => void;
  /** a file arrived; the page may want to reveal this pane */
  onFileLoaded?: () => void;
}) {
  const [input, setInput] = useState<Input>("samples");
  const [custom, setCustom] = useState("");
  const [sheet, setSheet] = useState(false);
  const [sheetH, setSheetH] = useState(48);

  const solution = useSolutionDraft(problem.code);
  const judge = useJudgeRunner({
    problemCode: problem.code,
    samples: problem.samples,
    customInput: input === "custom" ? custom : null,
  });

  const { language, source } = solution;
  const { busy, latest } = judge;
  const judgeable = CHECKED.includes(problem.checker.kind);
  const why = judgeable ? undefined : "this problem's checker is not on the judge yet";

  useEffect(() => {
    onStatus?.({ verdict: latest, busy: busy !== null });
  }, [latest, busy, onStatus]);

  /* Every action opens the results, so the verdict is never announced somewhere
     the reader is not looking. */
  const send = useCallback(
    (what: "run" | "submit", src: string, langId: string) => {
      if (!judgeable) return;
      setSheet(true);
      void (what === "run" ? judge.doRun(src, langId) : judge.doSubmit(src, langId));
    },
    [judge, judgeable],
  );

  const file = useFileSource({
    global: true,
    maxBytes: JUDGE.maxSourceBytes,
    accept: OFFERED.flatMap((l) => l.extensions),
    onLoad: ({ name, text, intent }) => {
      const found = languageForFile(name);
      const guessed = JUDGED.includes(found.id) ? found : languageById(JUDGE.defaultLanguage);
      solution.load(name, text, guessed.id);
      onFileLoaded?.();
      // straight from disk to the judge; the source is on screen either way
      if (intent === "submit") send("submit", text, guessed.id);
    },
  });

  const reset = () => {
    solution.toTemplate();
    judge.clearError();
  };

  const blocked = busy !== null || !judgeable;

  return (
    <div className="wb">
      {/* the top is the source: what it is written in and where it came from */}
      <FilterBar
        end={
          <>
            <TextButton onClick={() => file.pick("load")}>upload</TextButton>
            <TextButton onClick={() => file.pick("submit")} disabled={blocked}>
              submit file
            </TextButton>
            {/* what was written is asked about first; an untouched template just resets */}
            {solution.dirty ? (
              <ConfirmButton
                quiet
                onConfirm={reset}
                question="Start again from the template?"
                detail="The code in the editor goes. This cannot be undone."
                confirm="discard"
              >
                template
              </ConfirmButton>
            ) : (
              <TextButton onClick={reset}>template</TextButton>
            )}
          </>
        }
      >
        <Field label="Language">
          <SelectField
            value={language.id}
            options={OFFERED.map((l) => l.id)}
            labels={Object.fromEntries(OFFERED.map((l) => [l.id, l.label]))}
            onChange={solution.chooseLanguage}
            allowNone={false}
          />
        </Field>
        {solution.filename && <span className="mono dim wb__file bar__name">{solution.filename}</span>}
      </FilterBar>

      {file.input}

      {/* the results rise over this and stop at the foot, so run and submit stay in reach */}
      <div className="wb__body">
        <div className="wb__edit">
          <CodeEditor
            value={source}
            onChange={solution.setSource}
            language={language}
            onRun={() => send("run", source, language.id)}
            onSubmit={() => send("submit", source, language.id)}
            ariaLabel={`Solution to ${problem.title}`}
          />
        </div>

        {input === "custom" && (
          <div className="wb__custom">
            <FormRow label="custom input">
              <TextArea
                variant="mono"
                rows={3}
                value={custom}
                placeholder={problem.samples[0]?.input ?? ""}
                onChange={setCustom}
              />
            </FormRow>
          </div>
        )}

        <ResultsSheet
          open={sheet}
          onClose={() => setSheet(false)}
          height={sheetH}
          onHeight={setSheetH}
          verdict={latest}
          run={judge.run}
          submissions={judge.submissions}
          busy={busy}
          error={judge.error ?? file.error}
          language={language}
        />
      </div>

      {/* the foot is what is done with it, beside where the answer appears */}
      <div className="wb__foot">
        {/* one line, never a scroller — the detail is a keypress away */}
        <button
          type="button"
          className="wb__status"
          onClick={() => setSheet((o) => !o)}
          aria-expanded={sheet}
        >
          <span className="mono dim">results</span>
          {busy ? (
            <span className="mono dim wb__wait">
              {busy === "run" ? "running…" : "judging…"}
            </span>
          ) : latest ? (
            <VerdictMark code={latest} full />
          ) : (
            <span className="mono dim">{why ?? "not run yet"}</span>
          )}
          <span className="wb__status-end">
            {judge.submissions.length > 0 && (
              <span className="mono dim">
                {judge.submissions.length} submission{judge.submissions.length === 1 ? "" : "s"}
              </span>
            )}
            <span className="mono dim" aria-hidden>
              {sheet ? "▾" : "▴"}
            </span>
          </span>
        </button>

        <div className="wb__acts">
          <Segmented options={INPUTS} value={input} onChange={setInput} />
          <BarButton
            onClick={() => send("run", source, language.id)}
            disabled={blocked}
            title={why ?? "⌘↵"}
          >
            run
          </BarButton>
          <BarButton
            on
            onClick={() => send("submit", source, language.id)}
            disabled={blocked}
            title={why ?? "⇧⌘↵"}
          >
            submit
          </BarButton>
        </div>
      </div>

      <DropZones on={file.dragging}>
        <DropZone
          label="load into the editor"
          hint={language.extensions.slice(0, 3).join("  ")}
          onFile={(f) => void file.take(f, "load")}
        />
        {judgeable && (
          <DropZone
            label="load and submit"
            hint="straight to the judge"
            tone="go"
            onFile={(f) => void file.take(f, "submit")}
          />
        )}
      </DropZones>
    </div>
  );
}
