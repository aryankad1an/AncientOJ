"use client";

import { useId, useRef, useState } from "react";
import { JudgeAction, PLAY, RunPanel } from "./RunPanel";
import { Templates } from "./Templates";
import { MoreMenu, RunMenu, StartWith } from "./WorkbenchPhone";
import {
  BarButton,
  CodeEditor,
  Confirm,
  DropZone,
  DropZones,
  Field,
  FilterBar,
  Popover,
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
import { usePhone } from "@/lib/media";
import type { Action, RunKind, Runner } from "@/lib/runner";
import type { useSolutionDraft } from "@/lib/solution";

/** Only what the judge runs is offered. */
const OFFERED = LANGUAGES.filter((l) => JUDGED.includes(l.id));
const OFFERED_IDS = OFFERED.map((l) => l.id);
const OFFERED_LABELS = Object.fromEntries(OFFERED.map((l) => [l.id, l.label]));

export function Workbench({ problem, solution, judge, signedIn, panel, onPanel, onFileLoaded }: {
  problem: FullProblem;
  solution: ReturnType<typeof useSolutionDraft>;
  judge: Runner;
  signedIn: boolean | undefined;
  /** what is open under the code */
  panel: RunKind | null;
  onPanel: (panel: RunKind | null) => void;
  onFileLoaded: () => void;
}) {
  const notice = useId();
  const { language, source } = solution;
  const { refusal, noSamples, unjudged, send, busy } = judge;

  const phone = usePhone();
  // a phone asks what to start from, until there is an answer or code of the reader's own, and again on a reset
  const [start, setStart] = useState<"unasked" | "asked" | "done">("unasked");
  const starting = phone && !panel && (start === "asked" || (start === "unasked" && !solution.dirty));
  const begin = () => setStart("done");

  const file = useFileSource({
    global: true,
    maxBytes: JUDGE.maxSourceBytes,
    accept: OFFERED.flatMap((l) => l.extensions),
    onLoad: ({ name, text, intent }) => {
      const found = languageForFile(name);
      const guessed = JUDGED.includes(found.id) ? found : languageById(JUDGE.defaultLanguage);
      solution.load(name, text, guessed.id);
      begin();
      onFileLoaded();
      // straight from disk to the judge; the source is on screen either way
      if (intent === "submit") send("submit", text, guessed.id);
    },
  });

  const applyTemplate = (text: string) => {
    solution.applyTemplate(text);
    begin();
    judge.clearError();
  };

  const [asking, setAsking] = useState(false);
  const from = useRef<HTMLElement | null>(null);
  /** a submission is kept, so it is a slide away; a visitor is told to sign in at once */
  const ask = () => {
    if (!signedIn) return void send("submit", source, language.id);
    if (refusal("submit")) return;
    const at = document.activeElement;
    from.current = at instanceof HTMLElement && at !== document.body ? at : null;
    setAsking(true);
  };
  const act = (action: Action) => {
    begin();
    if (action === "submit") ask();
    else void send(action, source, language.id);
  };
  // the run key repeats what is open under the code
  const runs = panel ?? "samples";

  const templates = { language, source, dirty: solution.dirty, onApply: applyTemplate };
  const submit = (
    <Popover
      arrow
      align="end"
      width={300}
      open={asking}
      onOpen={setAsking}
      back={from}
      trigger={({ open, toggle }) => (
        <JudgeAction
          at="submit"
          label="submit"
          primary
          icon={<path d="M7 10V2M3 6l4-4 4 4M1 10v2h12v-2" fill="none" stroke="currentColor" strokeWidth="1.5" />}
          keys={["mod", "Shift", "Enter"]}
          expanded={open}
          onClick={open ? toggle : ask}
          busy={busy === "submit"}
          disabled={refusal("submit")}
          offerKeys={!unjudged && !open}
        />
      )}
    >
      {(close) => (
        <Confirm
          question="Submit your code?"
          detail={`It is judged on every test, as ${language.label}.`}
          confirm="submit"
          onConfirm={() => {
            close();
            // the results give the focus back to what has it now, and the slide is going
            from.current?.focus({ preventScroll: true });
            send("submit", source, language.id);
          }}
        />
      )}
    </Popover>
  );

  return (
    <div className="wb">
      {/* the top is the source: what it is written in and where it came from */}
      <FilterBar
        end={
          <>
            {phone ? (
              <RunMenu judge={judge} onSamples={() => act("samples")} onCustom={() => {
                begin();
                onPanel("custom");
              }} />
            ) : (
              <>
                <Spot name="upload">
                  <BarButton onClick={() => file.pick("load")} title="load a source file into the editor">
                    upload
                  </BarButton>
                </Spot>
                <Spot name="templates">
                  <Templates {...templates} />
                </Spot>
                <JudgeAction
                  at="run-samples"
                  label="run samples"
                  icon={PLAY}
                  keys={["mod", "Enter"]}
                  onClick={() => act("samples")}
                  busy={busy === "samples"}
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
              </>
            )}
            {submit}
            {phone && <MoreMenu {...templates} onUpload={() => file.pick("load")} onReset={() => {
              onPanel(null);
              applyTemplate(language.template);
              setStart("asked");
            }} />}
          </>
        }
      >
        <Field label="Language">
          <Spot name="language">
            <SelectField
              value={language.id}
              options={OFFERED_IDS}
              labels={OFFERED_LABELS}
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
        <div className="wb__edit" inert={starting || undefined}>
          <CodeEditor
            value={source}
            onChange={(text) => {
              solution.setSource(text);
              begin();
            }}
            language={language}
            drafted
            onRun={() => act(runs)}
            onSubmit={() => act("submit")}
            describedBy={unjudged ? notice : undefined}
            ariaLabel={`Solution to ${problem.title}`}
          />
        </div>
        {starting && <StartWith {...templates} onUpload={() => file.pick("load")} onBegin={begin} />}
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
