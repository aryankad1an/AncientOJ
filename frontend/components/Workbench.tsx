"use client";

import { useId, type ReactNode } from "react";
import { Templates } from "./Templates";
import {
  BarButton,
  CodeEditor,
  DropZone,
  DropZones,
  Field,
  FilterBar,
  FormRow,
  Keys,
  SelectField,
  TextArea,
  TextButton,
  useFileSource,
} from "./ui";
import {
  JUDGE,
  LANGUAGES,
  languageById,
  languageForFile,
  type FullProblem,
} from "@/lib/content";
import { JUDGED } from "@/lib/judge";
import type { Runner } from "@/lib/runner";
import type { useSolutionDraft } from "@/lib/solution";

/** Only what the judge runs is offered. */
const OFFERED = LANGUAGES.filter((l) => JUDGED.includes(l.id));

const NOTICE = "Submitted code and verdicts are public, even when a solution fails.";

export function Workbench({ problem, solution, judge, onFileLoaded }: {
  problem: FullProblem;
  solution: ReturnType<typeof useSolutionDraft>;
  judge: Runner;
  onFileLoaded: () => void;
}) {
  const notice = useId();
  const { language, source } = solution;
  const { blocked, noSamples, judgeable, send, mode, uncertain } = judge;
  const why = judgeable
    ? undefined
    : problem.withdrawn
      ? "this problem has been withdrawn"
      : "this problem's checker is not on the judge yet";

  const file = useFileSource({
    global: true,
    maxBytes: JUDGE.maxSourceBytes,
    accept: OFFERED.flatMap((l) => l.extensions),
    onLoad: ({ name, text, intent }) => {
      const found = languageForFile(name);
      const guessed = JUDGED.includes(found.id) ? found : languageById(JUDGE.defaultLanguage);
      solution.load(name, text, guessed.id);
      onFileLoaded();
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
            <JudgeAction
              label={mode === "samples" ? "Run samples" : "Run custom input"}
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
              disabled={blocked || !!uncertain}
              offerKeys={judgeable}
              title={why ?? NOTICE}
            />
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

      <p className="wb__notice" id={notice}>{why ?? NOTICE}</p>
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
            describedBy={notice}
            ariaLabel={`Solution to ${problem.title}`}
          />
        </div>
      </div>

      <DropZones on={file.dragging}>
        <DropZone
          label="load into the editor"
          hint={language.extensions.slice(0, 3).join("  ")}
          onFile={(f) => void file.take(f, "load")}
        />
        {!blocked && !uncertain && (
          <DropZone
            label="load and submit"
            hint={NOTICE}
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
export function CustomInput({ value, onChange, sample, onSend }: {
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
          value={value}
          placeholder="Enter stdin here, or leave blank for empty input"
          onChange={onChange}
        />
      </FormRow>
      <div className="wb__hint res__meta">
        <span>Custom runs show output only.</span>
        {!value && sample !== undefined && (
          <TextButton onClick={() => onChange(sample)}>use sample 1</TextButton>
        )}
      </div>
    </div>
  );
}
