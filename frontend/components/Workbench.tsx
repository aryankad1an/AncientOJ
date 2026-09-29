"use client";

import { useCallback, useEffect, useState } from "react";
import { ResultsSheet } from "./ResultsSheet";
import {
  BarButton,
  CodeEditor,
  DropZone,
  DropZones,
  Field,
  FilterBar,
  SelectField,
  ToggleChip,
  VerdictMark,
  useFileSource,
} from "./ui";
import {
  JUDGE,
  LANGUAGES,
  languageForFile,
  type FullProblem,
  type VerdictCode,
} from "@/lib/content";
import { useJudgeRunner, useSolutionDraft } from "@/lib/solution";

export type Status = { verdict: VerdictCode | null; busy: boolean };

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
  const [useCustom, setUseCustom] = useState(false);
  const [custom, setCustom] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [sheetH, setSheetH] = useState(48);

  const solution = useSolutionDraft(problem.code);
  const judge = useJudgeRunner({
    problemCode: problem.code,
    samples: problem.samples,
    customInput: useCustom ? custom : null,
  });

  const { language, source } = solution;
  const { busy, latest } = judge;

  useEffect(() => {
    onStatus?.({ verdict: latest, busy: busy !== null });
  }, [latest, busy, onStatus]);

  /* Every action opens the results, so the verdict is never announced somewhere
     the reader is not looking. */
  const send = useCallback(
    (what: "run" | "submit", src: string, langId: string) => {
      setSheet(true);
      void (what === "run" ? judge.doRun(src, langId) : judge.doSubmit(src, langId));
    },
    [judge],
  );

  const file = useFileSource({
    global: true,
    maxBytes: JUDGE.maxSourceBytes,
    accept: LANGUAGES.flatMap((l) => l.extensions),
    onLoad: ({ name, text, intent }) => {
      const guessed = languageForFile(name);
      solution.load(name, text, guessed.id);
      setConfirmReset(false);
      onFileLoaded?.();
      // straight from disk to the judge; the source is on screen either way
      if (intent === "submit") send("submit", text, guessed.id);
    },
  });

  /** Two presses: the first asks, the second discards. Nothing is lost silently. */
  const reset = () => {
    if (solution.dirty && !confirmReset) return setConfirmReset(true);
    solution.toTemplate();
    setConfirmReset(false);
    judge.clearError();
  };

  return (
    <div className="wb">
      <FilterBar
        end={
          <>
            <BarButton
              onClick={() => send("run", source, language.id)}
              disabled={busy !== null}
              title="⌘↵"
            >
              {busy === "run" ? "running…" : useCustom ? "run input" : "run samples"}
            </BarButton>
            <BarButton
              on
              onClick={() => send("submit", source, language.id)}
              disabled={busy !== null}
              title="⇧⌘↵"
            >
              {busy === "submit" ? "judging…" : "submit"}
            </BarButton>
          </>
        }
      >
        <Field label="Language">
          <SelectField
            value={language.id}
            options={LANGUAGES.map((l) => l.id)}
            labels={Object.fromEntries(LANGUAGES.map((l) => [l.id, l.label]))}
            onChange={(id) => {
              solution.chooseLanguage(id);
              setConfirmReset(false);
            }}
            allowNone={false}
          />
        </Field>
        <BarButton onClick={() => file.pick("load")} title="load a source file into the editor">
          upload
        </BarButton>
        <BarButton
          onClick={() => file.pick("submit")}
          disabled={busy !== null}
          title="choose a file and submit it"
        >
          submit file
        </BarButton>
        <BarButton on={confirmReset} onClick={reset}>
          {confirmReset ? "discard changes?" : "template"}
        </BarButton>
        <ToggleChip on={useCustom} onChange={setUseCustom}>
          {useCustom ? "hide custom input" : "custom input"}
        </ToggleChip>
        {solution.filename && <span className="mono dim wb__file">{solution.filename}</span>}
      </FilterBar>

      <input {...file.inputProps} />

      <div className="wb__edit">
        <CodeEditor
          value={source}
          onChange={(v) => {
            solution.setSource(v);
            setConfirmReset(false);
          }}
          language={language}
          onRun={() => send("run", source, language.id)}
          onSubmit={() => send("submit", source, language.id)}
          ariaLabel={`Solution to ${problem.title}`}
        />
      </div>

      {useCustom && (
        <div className="wb__custom">
          <label className="mono dim" htmlFor="custom-input">
            custom input
          </label>
          <textarea
            id="custom-input"
            className="wb__custom-t"
            value={custom}
            spellCheck={false}
            placeholder={problem.samples[0]?.input ?? ""}
            onChange={(e) => setCustom(e.target.value)}
          />
        </div>
      )}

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
          <span className="mono dim">not run yet</span>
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

      <DropZones on={file.dragging}>
        <DropZone
          label="load into the editor"
          hint={language.extensions.slice(0, 3).join("  ")}
          onFile={(f) => void file.take(f, "load")}
        />
        <DropZone
          label="load and submit"
          hint="straight to the judge"
          tone="go"
          onFile={(f) => void file.take(f, "submit")}
        />
      </DropZones>
    </div>
  );
}
