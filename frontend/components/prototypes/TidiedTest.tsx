"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import {
  BarButton, Busy, CodeEditor, Confirm, ConfirmButton, DataPane, Glide, IconButton, MenuPanel, Popover, Segmented, SplitPane,
  StateBox, TextArea, TextButton, TextField, TextLink, ToggleChip, VerdictMark, tip, useModKey, type MenuOption,
} from "../ui";
import type { Listed } from "../labs/TestStrip";
import { size } from "@/lib/bytes";
import { useCopy } from "@/lib/clipboard";
import { JUDGE, LANGUAGES, languageById, verdictLabel, type VerdictCode } from "@/lib/content";
import { LAB_LIMITS, LIBRARY, fullName, isStarter, originLabel, randomSeed, readyCode, readyOf, seedOf, starterOf, type Template, type Test } from "@/lib/labs";
import { failureOf, printedOther, testState, tooLongForSample } from "@/lib/projects";
import { notDrawn } from "./parts";

const ORIGINS = ["manual", "script"] as const;
const ANSWERS = ["solution", "custom"] as const;
const LANGS: MenuOption[] = LANGUAGES.map((l) => ({ value: l.id, label: l.label }));

type Props = Listed & {
  /** a run is under way, so another cannot start */
  locked: boolean;
  own: Template[];
  onChange: (patch: Partial<Test>) => void;
  onRun: () => void;
  onCopy: () => void;
  onRemove: () => void;
};

/** What a script opens by saying it is for. */
const saysOf = (t: Test) => (t.origin === "script" && !isStarter("generator", t.code) && /^\s*(?:\/\/|#)\s*(.+)/.exec(t.code)?.[1]) || "";

/**
 * The open test. One bar for it, over the script as well, so that run is always
 * at the end of it; and one line over each file, with its name, its switch and
 * what can be taken from it.
 */
export function TidiedTest(props: Props) {
  const { test, name, build, building, locked, onChange, onRun } = props;
  const scripted = test.origin === "script";
  const inText = fullName(name).toLowerCase();
  const empty = !(scripted ? test.code : test.input).trim();
  const tooLong = tooLongForSample(test, build);
  const mod = useModKey();
  const idle = locked ? "wait for the run under way to finish" : empty && (scripted ? "write the script first" : "type the input first");
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
    e.preventDefault();
    if (!idle) onRun();
  };
  return (
    <div className="tst__main" role="group" aria-label={fullName(name)} onKeyDown={onKeyDown}>
      <div className="tst__head" key={test.id}>
        <h2 className="tst__name">{name}</h2>
        {saysOf(test) && <span className="tdy__about">{saysOf(test)}</span>}
        <span className="mono tst__status"><Status {...props} empty={empty} /></span>
        <span className="tst__acts">
          <ToggleChip on={test.sample} onChange={(sample) => onChange({ sample })}
            disabled={tooLong && !test.sample && `too long to be a sample: its files may be ${size(JUDGE.sampleBytes)} at most`}
            title="a sample is printed in the statement as a worked example">sample</ToggleChip>
          <IconButton icon="duplicate" label={`Duplicate ${inText}`} onClick={props.onCopy} />
          <ConfirmButton icon="delete" title={`Delete ${inText}`} onConfirm={props.onRemove} question={`Delete ${inText}?`}
            detail={test.sample ? "The statement stops printing it, and the samples after it move up by one." : "The tests after it move up by one."} confirm="delete" />
          <span className="tdy__run"><BarButton on onClick={onRun} disabled={idle} title={`runs this test alone · ${mod} enter`}>run</BarButton></span>
        </span>
      </div>
      <Busy on={building} label={`Running ${inText}`}>
        <Glide open={scripted}>
          <SplitPane
            open={scripted}
            stack
            main={
              <div className="tst__body" key={test.id}>
                <div className="tst__files">
                  <Input {...props} />
                  <Expected {...props} />
                </div>
                <div className="tst__rest" data-glide="rest">
                  <Result {...props} />
                  {test.sample && (
                    <label className="tst__field">
                      <span className="mono dim">Explanation, printed under the sample (optional)</span>
                      <TextArea rows={2} maxLength={LAB_LIMITS.note} value={test.note} onChange={(note) => onChange({ note })} placeholder="Why this input gives this output" />
                    </label>
                  )}
                </div>
              </div>
            }
            side={scripted && <Script key={test.id} {...props} onRun={idle ? undefined : onRun} />}
          />
        </Glide>
      </Busy>
    </div>
  );
}

/** How it stands, in the verdict and a few words. What there is to say about it is said once, in the box below. */
function Status({ build, building, empty }: Props & { empty: boolean }) {
  if (building) return <span className="dim plain">running…</span>;
  if (testState(build) === "waiting") return <span className="dim plain">{empty ? "empty" : build ? "changed · run again" : "not run"}</span>;
  const code = build!.verdict as VerdictCode;
  return (
    <>
      <VerdictMark code={code} />
      <span className={code === "AC" ? "dim plain" : "acc plain"}>{code === "AC" ? `${build!.ms} ms` : verdictLabel(code).toLowerCase()}</span>
    </>
  );
}

/** The line over a file: its name, the switch that says where it comes from, and the file to take away. */
function Way({ label, text, bytes = 0, stale, children }: { label: string; text?: string | null; bytes?: number; stale?: boolean; children: ReactNode }) {
  const { done, copy } = useCopy(text ?? "");
  const what = label.toLowerCase();
  return (
    <div className="tst__way">
      <span className="mono dim">{label}</span>
      {children}
      {text && (
        <span className="tdy__take">
          {stale && <span className="mono dim plain">from the last run</span>}
          {/* the start of a file is not offered as if it were the file */}
          {bytes <= text.length && <button type="button" className="cpane__copy" data-done={done || undefined} onClick={() => void copy()}><span>{done ? "copied" : "copy"}</span></button>}
          <button type="button" className="cpane__save" aria-label={`download ${what}`} {...tip(`download ${what}`, true)} onClick={() => notDrawn("Downloading")}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden><path d="M8 2v8M4.5 7 8 10.5 11.5 7M2.5 13.5h11" /></svg>
          </button>
        </span>
      )}
    </div>
  );
}

const Shown = ({ label, text, bytes, stale }: { label: string; text: string; bytes: number; stale?: boolean }) => (
  <div className="tst__shown" data-old={stale || undefined}><DataPane label={label} text={text} bytes={bytes} limit={JUDGE.sampleBytes} inPage /></div>
);

function Input({ test, build, onChange }: Props) {
  const scripted = test.origin === "script";
  const printed = scripted && !!build && build.inputBytes > 0;
  return (
    <div className="tst__col">
      <Way label="Input" text={printed ? build.input : null} bytes={build?.inputBytes} stale={build?.stale}>
        <Segmented options={ORIGINS} value={test.origin} label={originLabel}
          onChange={(origin) => onChange(origin === "script" && isStarter("generator", test.code) ? { origin, code: starterOf("generator", test.lang) } : { origin })} />
      </Way>
      {!scripted ? (
        <StateBox tone={test.input.trim() ? undefined : "none"} title="No input" said="this test cannot run without one" foot>
          <TextArea rows={5} variant="mono" aria-label="Test input" value={test.input} onChange={(input) => onChange({ input })} placeholder="Type or paste exactly what a solution will read" />
        </StateBox>
      ) : printed ? (
        <Shown label="input" text={build.input} bytes={build.inputBytes} stale={build.stale} />
      ) : (
        <StateBox tone="none" title="No input yet" said="run the test to see what the script prints" />
      )}
    </div>
  );
}

function Expected({ test, build, onChange }: Props) {
  const typed = test.answer === "custom";
  const stopped = failureOf(test, build, "").solution;
  const printed = !typed && !stopped && !!build?.answer?.trim();
  return (
    <div className="tst__col" data-glide="expected">
      <Way label="Expected output" text={printed ? build!.answer : null} bytes={build?.answerBytes} stale={build?.stale}>
        <Segmented options={ANSWERS} value={test.answer} label={(v) => (v === "solution" ? "from solution" : "typed")} onChange={(answer) => onChange({ answer })} />
      </Way>
      {typed ? (
        <StateBox tone={test.expected.trim() ? undefined : "waiting"} title="No output" said="type the right answer, or take it from the solution" foot>
          <TextArea rows={5} variant="mono" aria-label="Expected output" value={test.expected} onChange={(expected) => onChange({ expected })} placeholder="Type or paste the right answer to this input" />
        </StateBox>
      ) : stopped ? (
        <StateBox tone="stopped" title="No output" said="why the solution stopped:"><pre className="sbox__pre">{stopped}</pre></StateBox>
      ) : printed ? (
        <Shown label="expected output" text={build!.answer!} bytes={build!.answerBytes} stale={build!.stale} />
      ) : (
        <StateBox tone="waiting" title="No output yet"
          said={test.origin !== "script" && !test.input.trim() ? "there is no input to run the solution on" : "run the test and the solution fills this in"} />
      )}
    </div>
  );
}

/** Only what the verdict beside the test's name leaves out: a right answer that is the expected one has nothing more to it. */
function Result({ test, build }: Props) {
  if (!build || build.stale || (build.verdict !== "AC" && build.verdict !== "WA")) return null;
  const wrong = build.verdict === "WA";
  const typed = test.answer === "custom";
  const other = typed && build.output !== null && (wrong || printedOther(build));
  if (!wrong && !other) return null;
  return (
    <StateBox tone={wrong ? "wrong" : "right"} title={wrong ? "Wrong answer" : "Correct answer"} said={`checker returned ${wrong ? "false" : "true"}`}
      act={<TextButton onClick={() => notDrawn("The checker")}>open checker →</TextButton>}>
      <div className="sbox__body">
        <p>
          {!wrong ? "The solution printed a different answer from the one typed, and the checker accepted it."
            : typed ? "Correct the expected output, the solution or the checker."
            : "This is the solution’s own output, so the solution or the checker is wrong."}
        </p>
        {other && <DataPane label="printed by your solution" text={build.output!} bytes={build.outputBytes} limit={JUDGE.sampleBytes} inPage />}
      </div>
    </StateBox>
  );
}

/** The script, in a box like the other two and level with them. */
function Script({ test, own, onChange, onRun }: Omit<Props, "onRun"> & { onRun?: () => void }) {
  return (
    <section className="tst__code" aria-label="Test script">
      <div className="tst__way">
        {/* a program always has a language, so it is not lit as a list that was narrowed is */}
        <Popover width={220} trigger={({ open, toggle }) => (
          <BarButton expanded={open} onClick={toggle}>{languageById(test.lang).label} <span className="menu__caret" data-open={open || undefined} aria-hidden>▾</span></BarButton>
        )}>
          {(close) => (
            <MenuPanel value={test.lang} options={LANGS} onChoose={(lang) => {
              onChange(isStarter("generator", test.code) ? { lang, code: starterOf("generator", lang) } : { lang });
              close();
            }} />
          )}
        </Popover>
        <div className="tst__seed" {...tip("rnd gives the same values on every run, until its seed changes")}>
          <label>
            <span className="mono dim">Seed</span>
            <TextField variant="mono" inputMode="numeric" value={test.seed} onChange={(v) => onChange({ seed: seedOf(v) })} placeholder="auto" />
          </label>
          <TextButton onClick={() => onChange({ seed: randomSeed() })}>random</TextButton>
        </div>
        <span className="fnc__acts">
          <TextLink href="/help/scripts" className="txtbtn mono">help</TextLink>
          <Popover width={420} align="end" trigger={({ open, toggle }) => <TextButton expanded={open} onClick={toggle}>load ▾</TextButton>}>
            {(close) => <Load test={test} own={own} onPick={(code) => { onChange({ code }); close(); }} />}
          </Popover>
        </span>
      </div>
      <div className="fnc__file">
        <div className="fnc__edit">
          <CodeEditor value={test.code} onChange={(code) => onChange({ code })} onRun={onRun} language={languageById(test.lang)} ariaLabel="Test script" />
        </div>
      </div>
    </section>
  );
}

const READY: MenuOption[] = LIBRARY.generator.map((r) => ({ value: r.id, label: r.title, desc: r.line.split(/(?<=\.) /)[0].replace(/[`*]/g, ""), also: r.also }));

/** Everything that puts another script in the place of this one: a template, a file, or the starting point. */
function Load({ test, own, onPick }: { test: Test; own: Template[]; onPick: (code: string) => void }) {
  const [view, setView] = useState<"default" | "own">("default");
  const [asked, setAsked] = useState<{ by: string; code: string } | null>(null);
  const ready = readyOf("generator", test.lang, test.code);
  const written = !!test.code.trim() && !isStarter("generator", test.code) && !ready;
  const put = (by: string, code: string) => (written ? setAsked({ by, code }) : onPick(code));
  const starter = starterOf("generator", test.lang);
  if (asked) return <Confirm question="Replace your code?" detail={`${asked.by} takes the place of what is written here.`} confirm="replace" onConfirm={() => onPick(asked.code)} />;
  return (
    <div className="templates">
      <Segmented options={["default", "own"] as const} value={view} label={(v) => (v === "own" ? "your own" : v)} onChange={setView} />
      {view === "default" ? (
        <MenuPanel value={ready?.id ?? ""} options={READY} searchable searchLabel="find a script" onChoose={(id) => {
          const made = LIBRARY.generator.find((r) => r.id === id)!;
          put(`“${made.title}”`, readyCode("generator", made, test.lang));
        }} />
      ) : (
        <p className="res__meta">{own.length} kept in this project. They are listed and saved here, as they are today.</p>
      )}
      <div className="tdy__other">
        <TextButton onClick={() => notDrawn("Uploading a file")}>upload a file</TextButton>
        <TextButton disabled={test.code === starter && "this is the starting point already"} onClick={() => put("The starting point", starter)}>reset</TextButton>
      </div>
    </div>
  );
}
