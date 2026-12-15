"use client";

import { useCallback, useEffect, useState } from "react";
import { Templates } from "./Templates";
import { DEFAULT_HEIGHT, ResultsSheet } from "./ResultsSheet";
import {
  BarButton,
  CodeEditor,
  DropZone,
  DropZones,
  Field,
  FilterBar,
  FormRow,
  Keys,
  Segmented,
  SelectField,
  TextArea,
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
import { useJudgeRunner } from "@/lib/runner";
import { useSolutionDraft } from "@/lib/solution";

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
  const [sheetH, setSheetH] = useState(DEFAULT_HEIGHT);

  const solution = useSolutionDraft(problem.code);
  const judge = useJudgeRunner({
    problemCode: problem.code,
    samples: problem.samples,
    customInput: input === "custom" ? custom : null,
  });

  const { language, source } = solution;
  const { busy, latest, action } = judge;
  const resultLabel = action === "submit" ? "submission" : judge.run?.custom ? "custom run" : "sample run";
  const judgeable = CHECKED.includes(problem.checker.kind);
  const why = judgeable ? undefined : "this problem's checker is not on the judge yet";

  const noSamples = input === "samples" && !problem.samples.length;
  const blocked = busy !== null || !judgeable;

  useEffect(() => {
    onStatus?.({ verdict: latest, busy: busy !== null });
  }, [latest, busy, onStatus]);

  /* Every action opens the results, so the verdict is never announced somewhere
     the reader is not looking. */
  const send = useCallback(
    (what: "run" | "submit", src: string, langId: string) => {
      if (blocked || (what === "run" && noSamples)) return;
      setSheet(true);
      void (what === "run" ? judge.doRun(src, langId) : judge.doSubmit(src, langId));
    },
    [judge, blocked, noSamples],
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

  const applyTemplate = (text: string) => {
    solution.applyTemplate(text);
    judge.clearError();
  };

  return (
    <div className="wb">
      {/* the top is the source: what it is written in and where it came from */}
      <FilterBar
        end={
          <>
            <BarButton onClick={() => file.pick("load")} title="load a source file into the editor">
              upload
            </BarButton>
            <Templates language={language} source={source} dirty={solution.dirty} onApply={applyTemplate} />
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

      {file.error && <p className="res__err" role="alert">{file.error}</p>}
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

        {input === "custom" && !sheet && (
          <div className="wb__custom" onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              send(e.shiftKey ? "submit" : "run", source, language.id);
            }
          }}>
            <FormRow label="custom input">
              <TextArea
                variant="mono"
                rows={3}
                autoFocus
                value={custom}
                placeholder="Enter stdin here, or leave blank for empty input"
                onChange={setCustom}
              />
            </FormRow>
            <div className="wb__hint res__meta">
              <span>Run shows output only. Submit checks all tests.</span>
              {!custom && problem.samples.length > 0 && (
                <button type="button" onClick={() => setCustom(problem.samples[0].input)}>
                  Use sample 1
                </button>
              )}
            </div>
          </div>
        )}

        <ResultsSheet
          open={sheet}
          onClose={() => setSheet(false)}
          height={sheetH}
          onHeight={setSheetH}
          run={judge.run}
          submissions={judge.submissions}
          busy={busy}
          samples={problem.samples}
          action={action}
          error={judge.error}
          clearError={judge.clearError}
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
          <span className="mono dim">{latest && !busy ? resultLabel : "results"}</span>
          <span className="wb__feedback" role="status" aria-atomic="true">
            {busy ? (
              <span className="mono dim wb__wait">
                {busy === "run" ? "running…" : "judging…"}
              </span>
            ) : judge.error ? (
              <span className="mono acc">error</span>
            ) : latest ? (
              <VerdictMark code={latest} full />
            ) : (
              <span className="mono dim">{why ?? (noSamples ? "no samples" : "not run yet")}</span>
            )}
          </span>
          <span className="wb__status-end">
            <span className="mono dim" aria-hidden>
              {sheet ? "▾" : "▴"}
            </span>
          </span>
        </button>

        <div className="wb__acts">
          <Segmented options={INPUTS} value={input}
            label={(v) => v === "samples" ? `samples · ${problem.samples.length}` :
              sheet && input === "custom" ? "edit input" : "custom"}
            onChange={(mode) => {
              setInput(mode);
              setSheet(false);
            }}
          />
          <div className="wb__action">
            <BarButton
              onClick={() => send("run", source, language.id)}
              disabled={blocked || noSamples}
              title={why ?? (noSamples ? "No samples available" : undefined)}
            >
              <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
                <path d="M2 1v10l9-5z" />
              </svg>run
            </BarButton>
            {/* a key that cannot work is not offered; a busy one still is */}
            {judgeable && !noSamples && (
              <span className="wb__shortcut" aria-hidden><Keys keys={["mod", "Enter"]} /></span>
            )}
          </div>
          <div className="wb__action">
            <BarButton
              on
              onClick={() => send("submit", source, language.id)}
              disabled={blocked}
              title={why}
            >
              <svg aria-hidden width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M7 10V2M3 6l4-4 4 4M1 10v2h12v-2" />
              </svg>submit
            </BarButton>
            {judgeable && (
              <span className="wb__shortcut" aria-hidden><Keys keys={["mod", "Shift", "Enter"]} /></span>
            )}
          </div>
        </div>
      </div>

      <DropZones on={file.dragging}>
        <DropZone
          label="load into the editor"
          hint={language.extensions.slice(0, 3).join("  ")}
          onFile={(f) => void file.take(f, "load")}
        />
        {!blocked && (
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
