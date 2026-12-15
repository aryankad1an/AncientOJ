"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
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
          <CustomInput value={custom} onChange={setCustom} sample={problem.samples[0]?.input}
            onSend={(what) => send(what, source, language.id)} />
        )}

        <ResultsSheet
          open={sheet}
          onClose={() => setSheet(false)}
          height={sheetH}
          onHeight={setSheetH}
          run={judge.run}
          submissions={judge.submissions}
          busy={busy}
          sampleCount={problem.samples.length}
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
          <JudgeAction
            label="run"
            icon={<path d="M2 1v10l9-5z" fill="currentColor" />}
            keys={["mod", "Enter"]}
            onClick={() => send("run", source, language.id)}
            disabled={blocked || noSamples}
            // a key that cannot work is not offered; a busy one still is
            offerKeys={judgeable && !noSamples}
            title={why ?? (noSamples ? "No samples available" : undefined)}
          />
          <JudgeAction
            label="submit"
            primary
            icon={<path d="M7 10V2M3 6l4-4 4 4M1 10v2h12v-2" fill="none" stroke="currentColor" strokeWidth="1.5" />}
            keys={["mod", "Shift", "Enter"]}
            onClick={() => send("submit", source, language.id)}
            disabled={blocked}
            offerKeys={judgeable}
            title={why}
          />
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

/** Run or submit, with the keys that do the same shown when the pointer rests on it. */
function JudgeAction({ label, icon, keys, onClick, disabled, offerKeys, title, primary = false }: {
  label: string;
  icon: ReactNode;
  keys: string[];
  onClick: () => void;
  disabled: boolean;
  offerKeys: boolean;
  title?: string;
  primary?: boolean;
}) {
  return (
    <div className="wb__action">
      <BarButton on={primary} onClick={onClick} disabled={disabled} title={title}>
        <svg aria-hidden width="12" height="12" viewBox={primary ? "0 0 14 14" : "0 0 12 12"}>{icon}</svg>
        {label}
      </BarButton>
      {offerKeys && <span className="wb__shortcut" aria-hidden><Keys keys={keys} /></span>}
    </div>
  );
}

/** The reader's own stdin, under the code. ⌘↵ runs it and ⇧⌘↵ submits, as in the editor. */
function CustomInput({ value, onChange, sample, onSend }: {
  value: string;
  onChange: (v: string) => void;
  /** the first sample's input, offered while the field is empty */
  sample?: string;
  onSend: (what: "run" | "submit") => void;
}) {
  return (
    <div className="wb__custom" onKeyDown={(e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        onSend(e.shiftKey ? "submit" : "run");
      }
    }}>
      <FormRow label="custom input">
        <TextArea
          variant="mono"
          rows={3}
          autoFocus
          value={value}
          placeholder="Enter stdin here, or leave blank for empty input"
          onChange={onChange}
        />
      </FormRow>
      <div className="wb__hint res__meta">
        <span>Run shows output only. Submit checks all tests.</span>
        {!value && sample !== undefined && (
          <TextButton onClick={() => onChange(sample)}>use sample 1</TextButton>
        )}
      </div>
    </div>
  );
}
