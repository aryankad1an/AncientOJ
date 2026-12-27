"use client";

import { useId } from "react";
import { JudgeAction, PLAY, RunPanel } from "./RunPanel";
import { Templates } from "./Templates";
import {
  BarButton,
  CodeEditor,
  DropZone,
  DropZones,
  Field,
  FilterBar,
  SelectField,
  Spot,
  ToggleChip,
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
import type { Action, RunKind, Runner } from "@/lib/runner";
import type { useSolutionDraft } from "@/lib/solution";

/** Only what the judge runs is offered. */
const OFFERED = LANGUAGES.filter((l) => JUDGED.includes(l.id));

export function Workbench({ problem, solution, judge, signedIn, panel, onPanel, onFileLoaded }: {
  problem: FullProblem;
  solution: ReturnType<typeof useSolutionDraft>;
  judge: Runner;
  signedIn: boolean;
  /** what is open under the code */
  panel: RunKind | null;
  onPanel: (panel: RunKind | null) => void;
  onFileLoaded: () => void;
}) {
  const notice = useId();
  const { language, source } = solution;
  const { refusal, noSamples, unjudged, send } = judge;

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

  const act = (action: Action) => void send(action, source, language.id);
  // the run key repeats what is open under the code
  const runs = panel ?? "samples";

  return (
    <div className="wb">
      {/* the top is the source: what it is written in and where it came from */}
      <FilterBar
        end={
          <>
            <Spot name="upload">
              <BarButton onClick={() => file.pick("load")} title="load a source file into the editor">
                upload
              </BarButton>
            </Spot>
            <Spot name="templates">
              <Templates language={language} source={source} dirty={solution.dirty} onApply={applyTemplate} />
            </Spot>
            <JudgeAction
              at="run-samples"
              label="run samples"
              icon={PLAY}
              keys={["mod", "Enter"]}
              onClick={() => act("samples")}
              disabled={refusal("samples")}
              // a key that cannot work is not offered; a busy one still is
              offerKeys={!unjudged && !noSamples && runs === "samples"}
            />
            <Spot name="custom-input">
              <ToggleChip on={panel === "custom"} onChange={(on) => onPanel(on ? "custom" : null)}
                title="run your code on input of your own">
                {panel === "custom" ? "hide input" : "custom input"}
              </ToggleChip>
            </Spot>
            <JudgeAction
              at="submit"
              label="submit"
              primary
              icon={<path d="M7 10V2M3 6l4-4 4 4M1 10v2h12v-2" fill="none" stroke="currentColor" strokeWidth="1.5" />}
              keys={["mod", "Shift", "Enter"]}
              onClick={() => act("submit")}
              disabled={refusal("submit")}
              offerKeys={!unjudged}
            />
          </>
        }
      >
        <Field label="Language">
          <Spot name="language">
            <SelectField
              value={language.id}
              options={OFFERED.map((l) => l.id)}
              labels={Object.fromEntries(OFFERED.map((l) => [l.id, l.label]))}
              onChange={solution.chooseLanguage}
              allowNone={false}
            />
          </Spot>
        </Field>
        {solution.filename && <span className="mono dim wb__file bar__name">{solution.filename}</span>}
      </FilterBar>

      {unjudged && <p className="wb__notice" id={notice}>{unjudged}</p>}
      {file.input}

      {file.error && <p className="res__err" role="alert">{file.error}</p>}
      <div className="wb__body">
        <div className="wb__edit">
          <CodeEditor
            value={source}
            onChange={solution.setSource}
            language={language}
            onRun={() => act(runs)}
            onSubmit={() => act("submit")}
            describedBy={unjudged ? notice : undefined}
            ariaLabel={`Solution to ${problem.title}`}
          />
        </div>
        {panel && <RunPanel key={panel} kind={panel} judge={judge} problem={problem} signedIn={signedIn}
          onSend={act} onClose={() => onPanel(null)} />}
      </div>

      <DropZones on={file.dragging}>
        <DropZone
          label="load into the editor"
          hint={language.extensions.slice(0, 3).join("  ")}
          onFile={(f) => void file.take(f, "load")}
        />
        {!refusal("submit") && (
          <DropZone
            label="load and submit"
            hint="judged on every test"
            tone="go"
            onFile={(f) => void file.take(f, "submit")}
          />
        )}
      </DropZones>
    </div>
  );
}
