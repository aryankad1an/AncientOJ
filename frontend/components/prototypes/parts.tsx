"use client";

import { useState, type ReactNode } from "react";
import {
  BarButton, CodeEditor, Confirm, DataPane, MenuPanel, Popover, TextArea, TextButton, TextField, tip, toast, useModKey,
  type MenuOption,
} from "../ui";
import { JUDGE, LANGUAGES, languageById } from "@/lib/content";
import { TABS, randomSeed, seedOf } from "@/lib/labs";
import { PROJECT, about, isEmpty, says, start, type Bench, type Look, type T } from "./model";

/** What only the real page can do. */
export const notDrawn = (what: string) => toast(`${what} is not part of this prototype.`);

/* ------------------------------------------------------------ how it stands */

const SHAPES: Record<Look | "busy", ReactNode> = {
  right: <path d="m3 8.5 3.2 3.2L13 4.5" />,
  wrong: <path d="m4 4 8 8M12 4l-8 8" />,
  stopped: <path d="M8 3v6M8 11.6v1" />,
  waiting: <circle cx="8" cy="8" r="4.5" strokeDasharray="2.4 2.2" />,
  empty: <path d="M4 8h8" />,
  busy: <circle cx="8" cy="8" r="4.5" strokeDasharray="9 20" />,
};

/** How a test stands, as one mark. Its words are always beside it, so it says nothing itself. */
export const Mark = ({ look, busy }: { look: Look; busy?: boolean }) => (
  <svg className="pt-mark" data-look={busy ? "busy" : look} viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
    {SHAPES[busy ? "busy" : look]}
  </svg>
);

/** What a test is, beside its number. One that nobody has described is shown by its own first lines, set as data. */
export const About = ({ t }: { t: T }) => <span className="pt-about" data-raw={(!says(t) && !!start(t)) || undefined}>{about(t)}</span>;

/* ------------------------------------------------------------------- menus */

/** A choice as a word with a caret: it says what is chosen, and is not a box. */
export function Pick({ value, options, onChange, say, width = 230, align, label }: {
  value: string;
  options: readonly MenuOption[];
  onChange: (v: string) => void;
  /** what the word is, where that is not the option's own name */
  say?: ReactNode;
  width?: number;
  align?: "start" | "end";
  /** what is being chosen, for a screen reader */
  label: string;
}) {
  return (
    <Popover width={width} align={align} trigger={({ open, toggle }) => (
      <button type="button" className="pt-pick" aria-expanded={open} aria-label={label} onClick={toggle}>
        {say ?? options.find((o) => o.value === value)?.label}
        <span className="pt-pick__caret" aria-hidden>▾</span>
      </button>
    )}>
      {(close) => <MenuPanel value={value} options={options} searchable={options.length > 7} onChoose={(v) => { onChange(v); close(); }} />}
    </Popover>
  );
}

export const LANG_OPTIONS: MenuOption[] = LANGUAGES.map((l) => ({ value: l.id, label: l.label }));
export const FROM: MenuOption[] = [
  { value: "typed", label: "typed by hand" },
  { value: "script", label: "printed by a script" },
];
export const ANSWER: MenuOption[] = [
  { value: "solution", label: "what your solution prints" },
  { value: "typed", label: "typed by hand" },
];

export type Act = { id: string; label: string; meta?: string; run: () => void };

/** Everything done now and then, behind one word. Deleting asks first, in the same place. */
export function More({ t, b, acts, word = "more", align = "end" }: { t: T; b: Bench; acts: Act[]; word?: string; align?: "start" | "end" }) {
  const [asking, setAsking] = useState(false);
  const all = [...acts, { id: "delete", label: "delete", run: () => setAsking(true) }];
  return (
    <Popover width={asking ? 300 : 250} align={align} trigger={({ open, toggle }) => (
      <TextButton expanded={open} onClick={() => { setAsking(false); toggle(); }}>{word}</TextButton>
    )}>
      {(close) => asking ? (
        <Confirm question={`Delete ${nameOf(t, b)}?`} detail="The ones after it move up by one." confirm="delete" onConfirm={() => { close(); b.remove([t.id]); }} />
      ) : (
        <MenuPanel value="" options={all.map(({ id, label, meta }) => ({ value: id, label, meta }))} onChoose={(id) => {
          all.find((x) => x.id === id)!.run();
          if (id !== "delete") close();
        }} />
      )}
    </Popover>
  );
}

/** What a test is called in a sentence. */
export const nameOf = (t: T, b: Bench) => (t.sample ? `sample ${b.name(t).slice(1)}` : `number ${b.name(t)}`);

/** The rare things that can be done to a test, wherever a design keeps them. */
export const acts = (t: T, b: Bench): Act[] => [
  { id: "sample", label: t.sample ? "take out of the statement" : "show in the statement", run: () => toggleSample(t, b) },
  { id: "copy", label: "duplicate", run: () => void b.add(t.origin, t) },
  ...(t.origin === "script" ? scriptActs(t, b) : []),
];
export const scriptActs = (t: T, b: Bench): Act[] => [
  { id: "template", label: "start from a template", run: () => notDrawn("The list of templates") },
  { id: "upload", label: "upload a script", run: () => notDrawn("Uploading") },
  { id: "reset", label: "clear the script", run: () => b.patch(t.id, { code: "" }) },
];

const TOO_LONG = `Too long for the statement: a sample's files may be ${JUDGE.sampleBytes} bytes at most.`;
export const tooLong = (t: T) => !t.sample && (t.inputBytes > JUDGE.sampleBytes || t.outputBytes > JUDGE.sampleBytes) && TOO_LONG;
/** The reason is said when it is asked for, not hidden behind a greyed out button. */
export const toggleSample = (t: T, b: Bench) => {
  const why = tooLong(t);
  if (why) toast(why, { error: true });
  else b.patch(t.id, { sample: !t.sample });
};

/** Which seed the script starts from: its own, a typed one, or another at random. */
export function Seed({ t, b, say }: { t: T; b: Bench; say?: (seed: string) => ReactNode }) {
  return (
    <Popover width={250} trigger={({ open, toggle }) => (
      <button type="button" className="pt-pick" aria-expanded={open} aria-label="Seed" onClick={toggle}>
        {say ? say(t.seed) : `seed ${t.seed || "auto"}`}
        <span className="pt-pick__caret" aria-hidden>▾</span>
      </button>
    )}>
      {(close) => (
        <div className="pt-seed">
          <p>The script prints the same numbers on every run, until its seed changes.</p>
          <TextField variant="mono" inputMode="numeric" autoFocus value={t.seed} onChange={(v) => b.patch(t.id, { seed: seedOf(v) })} onEnter={close} placeholder="auto" />
          <div>
            <TextButton onClick={() => b.patch(t.id, { seed: randomSeed() })}>pick at random</TextButton>
            {t.seed && <TextButton onClick={() => b.patch(t.id, { seed: "" })}>back to auto</TextButton>}
          </div>
        </div>
      )}
    </Popover>
  );
}

/* ------------------------------------------------------------------- files */

/** The language a test's script is in, as a word that can be changed. */
export const Lang = ({ t, b }: { t: T; b: Bench }) => (
  <Pick label="Language" value={t.lang} options={LANG_OPTIONS} width={170} onChange={(lang) => b.patch(t.id, { lang })} />
);

export const Script = ({ t, b, autoFocus }: { t: T; b: Bench; autoFocus?: boolean }) => (
  <CodeEditor key={t.id} value={t.code} onChange={(code) => b.patch(t.id, { code })} onRun={() => b.run([t.id])}
    language={languageById(t.lang)} ariaLabel="Script" autoFocus={autoFocus} />
);

const Listing = ({ label, text, bytes, none }: { label: string; text: string; bytes: number; none: ReactNode }) =>
  text ? (
    <DataPane label={label} text={text} bytes={bytes} href={`data:text/plain,${encodeURIComponent(text)}`} limit={JUDGE.sampleBytes} />
  ) : (
    <p className="pt-none">{none}</p>
  );

/** What a solution reads: a field where it is typed, and what the script printed otherwise. */
export const InputFile = ({ t, b, rows = 8 }: { t: T; b: Bench; rows?: number }) =>
  t.origin === "typed" ? (
    <TextArea key={t.id} rows={rows} variant="mono" aria-label="Input" value={t.input} onChange={(input) => b.patch(t.id, { input })} placeholder="Type or paste exactly what a solution will read" />
  ) : (
    <Listing label="input" text={t.input} bytes={t.inputBytes} none="Run it to see what the script prints." />
  );

/** The answer to it: what the solution printed, or what was typed, with what was printed beside it where the checker refused it. */
export const OutputFile = ({ t, b, rows = 8 }: { t: T; b: Bench; rows?: number }) => {
  const printed = (
    <Listing label="answer" text={t.output} bytes={t.outputBytes}
      none={t.look === "stopped" ? `No answer: your solution went ${t.said}.` : isEmpty(t) ? "There is no input to answer yet." : "Run it and your solution fills this in."} />
  );
  if (t.answer === "solution") return printed;
  const field = <TextArea rows={rows} variant="mono" aria-label="Expected answer" value={t.expected} onChange={(expected) => b.patch(t.id, { expected })} placeholder="Type or paste the right answer" />;
  // side by side, line against line, which is how the two are compared
  return t.look !== "wrong" ? field : (
    <div className="pt-differs">
      <div><p className="mono plain acc">you typed</p>{field}</div>
      <div><p className="mono plain acc">your solution printed</p>{printed}</div>
    </div>
  );
};

/** One button that runs one test. Nothing else on the page is filled. */
export function Run({ t, b, children = "run", keys = true }: { t: T; b: Bench; children?: ReactNode; keys?: boolean }) {
  const mod = useModKey();
  const busy = b.running.has(t.id);
  return (
    <span className="pt-run">
      <BarButton on onClick={() => b.run([t.id])} disabled={(isEmpty(t) && "there is nothing to run yet") || (busy && "it is running")}>
        {children}
        {keys && <kbd className="pt-key">{mod}⏎</kbd>}
      </BarButton>
    </span>
  );
}

/* ----------------------------------------------------------------- project */

/** Whether the problem is out, and the one thing to do about it: three boxes of the bar, as one word. */
export function Publish({ b, align = "end" }: { b: Bench; align?: "start" | "end" }) {
  if (b.edited) return <BarButton onClick={() => { b.published(); toast(`Published as ${PROJECT.code}.`); }}>publish edits</BarButton>;
  return (
    <Popover width={240} align={align} trigger={({ open, toggle }) => (
      <TextButton expanded={open} onClick={toggle}><span className="pt-live">{PROJECT.code} · public</span></TextButton>
    )}>
      {(close) => (
        <div className="pt-seed">
          <p>Approved, and in the problemset as it stands here. There is nothing new to publish.</p>
          <div>
            <TextButton onClick={() => { close(); notDrawn("The problem's page"); }}>open it →</TextButton>
            <TextButton onClick={() => { close(); notDrawn("Unpublishing"); }}>unpublish</TextButton>
          </div>
        </div>
      )}
    </Popover>
  );
}

export const SECTIONS = TABS.map((t) => t.label);
export const goTo = (section: string) => section !== "Tests" && notDrawn(section);

/** The sections by name, wherever a design puts them. */
export function Sections({ b, className, children }: { b: Bench; className: string; children?: ReactNode }) {
  const ready = !b.bad.length && !b.undone.length;
  return (
    <nav className={className} aria-label="Project sections">
      {SECTIONS.map((s) => {
        const here = s === "Tests";
        return (
          <div key={s} className={`${className}__of`}>
            <button type="button" aria-current={here ? "page" : undefined} onClick={() => goTo(s)} {...tip(here && !ready && "needs work before it can be published")}>
              {s}
              {here && !ready && <span className="pt-todo" aria-label="needs work" />}
            </button>
            {here && children}
          </div>
        );
      })}
    </nav>
  );
}

/** What adding one offers, asked once, as it is made. */
export function Add({ b, children, onAdd, align }: { b: Bench; children: (p: { open: boolean; toggle: () => void }) => ReactNode; onAdd?: (id: string) => void; align?: "start" | "end" }) {
  return (
    <Popover width={250} align={align} trigger={children}>
      {(close) => (
        <MenuPanel value="" options={[
          { value: "typed", label: "typed by hand", desc: "a small input you write out" },
          { value: "script", label: "printed by a script", desc: "a large or random one" },
        ]} onChoose={(v) => { close(); const id = b.add(v as T["origin"]); onAdd?.(id); }} />
      )}
    </Popover>
  );
}

/** How the set stands, in one line that never says the same thing twice. */
export const tally = (b: Bench) =>
  b.running.size > 1 ? `running, ${b.running.size} to go`
    : b.passed === b.tests.length ? `all ${b.passed} passed`
    : [`${b.passed} of ${b.tests.length} passed`, b.bad.length && `${b.bad.length} failed`, b.undone.length && `${b.undone.length} not run`].filter(Boolean).join(" · ");
