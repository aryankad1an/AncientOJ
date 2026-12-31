"use client";

import type { ReactNode } from "react";
import { JudgeNotice, RunView } from "./JudgeResults";
import { BarButton, BarLink, CollapseButton, FormRow, Keys, TextArea, TextButton, spot, type Why } from "./ui";
import { problemHref, type FullProblem } from "@/lib/content";
import { signInHref } from "@/lib/nav";
import type { Action, RunKind, Runner } from "@/lib/runner";

/** Under the code: the latest run on the samples, or the reader's own input beside what it printed. */
export function RunPanel({ kind, judge, problem, signedIn, onSend, onClose }: {
  kind: RunKind;
  judge: Runner;
  problem: FullProblem;
  /** not known until the API has said who is here */
  signedIn: boolean | undefined;
  onSend: (action: Action) => void;
  onClose: () => void;
}) {
  const custom = kind === "custom";
  // while a run is out, the one before it would read as its answer
  const run = judge.busy === kind ? undefined : judge.runs[kind];
  const result = (
    <>
      <JudgeNotice judge={judge} action={kind} tests={custom ? 1 : problem.samples.length} />
      {run && <RunView key={run.at} run={run} stdin={judge.custom} />}
    </>
  );
  return (
    <div className="wb__run" role="region" aria-label="Run"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) {
          e.preventDefault();
          onClose();
        }
      }}>
      <div className="sheet__head">
        <span className="mono">{custom ? "Custom input" : "Samples"}</span>
        <span className="wb__run-end">
          {custom && signedIn && (
            <JudgeAction
              label="Run input"
              icon={PLAY}
              keys={["mod", "Enter"]}
              onClick={() => onSend("custom")}
              busy={judge.busy === "custom"}
              disabled={judge.refusal("custom")}
              offerKeys={!judge.unjudged}
            />
          )}
          <CollapseButton open onToggle={onClose} label="run" />
        </span>
      </div>
      <div className="res__body">
        {!signedIn ? <SignInToJudge problem={problem} known={signedIn === false} /> : custom ? (
          <div className="run-io">
            <CustomInput value={judge.custom} onChange={judge.setCustom}
              sample={problem.samples[0]?.input} onSend={onSend} />
            <div>
              {result}
              {!run && !judge.busy && judge.error?.action !== kind &&
                <p className="res__idle dim">What your code prints shows here.</p>}
            </div>
          </div>
        ) : result}
      </div>
    </div>
  );
}

export function SignInToJudge({ problem, known }: {
  problem: FullProblem;
  /** nobody is signed in, rather than no answer yet to who is */
  known: boolean;
}) {
  if (!known) return <p className="res__idle dim">Checking whether you’re signed in…</p>;
  return (
    <div className="run-options">
      Sign in to run or submit code. <BarLink href={signInHref(problemHref(problem.code))}>Sign in</BarLink>
    </div>
  );
}

export const PLAY = <path d="M2 1v10l9-5z" fill="currentColor" />;

/** Run or submit, with the keys that do the same shown when the pointer rests on it. */
export function JudgeAction({ at, label, icon, keys, onClick, disabled, busy, offerKeys, primary = false, expanded }: {
  /** the place a tip knows it by */
  at?: string;
  label: string;
  icon: ReactNode;
  keys: string[];
  onClick: () => void;
  disabled: Why;
  /** it is what the judge is doing now */
  busy: boolean;
  offerKeys: boolean;
  primary?: boolean;
  /** whether the question it opens is open */
  expanded?: boolean;
}) {
  return (
    <div className="wb__action" data-primary={primary || undefined} {...spot(at)}>
      <BarButton on={primary} busy={busy} expanded={expanded} onClick={onClick} disabled={disabled}>
        <svg aria-hidden width="12" height="12" viewBox={primary ? "0 0 14 14" : "0 0 12 12"}>{icon}</svg>
        {label}
      </BarButton>
      {offerKeys && <span className="wb__shortcut" aria-hidden><Keys keys={keys} /></span>}
    </div>
  );
}

/** The reader's own stdin. ⌘↵ runs it and ⇧⌘↵ asks to submit, as in the editor. */
function CustomInput({ value, onChange, sample, onSend }: {
  value: string;
  onChange: (v: string) => void;
  /** the first sample's input, offered while the field is empty */
  sample?: string;
  onSend: (action: Action) => void;
}) {
  return (
    <div className="wb__custom" onKeyDown={(e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        onSend(e.shiftKey ? "submit" : "custom");
      }
    }}>
      <FormRow label="input">
        <TextArea
          variant="mono"
          rows={5}
          value={value}
          placeholder="Enter stdin here, or leave blank for empty input"
          onChange={onChange}
        />
      </FormRow>
      {!value && sample !== undefined && (
        <div className="wb__hint res__meta">
          <TextButton onClick={() => onChange(sample)}>use sample 1</TextButton>
        </div>
      )}
    </div>
  );
}
