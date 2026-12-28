"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { Keys, MenuPanel, Popover, Segmented, Sweep, TextButton, toast, useModKey, type MenuOption } from "../ui";
import { size } from "@/lib/bytes";
import { randomSeed } from "@/lib/labs";
import { PROJECT, about, word, type Bench, type T } from "./model";
import { About, InputFile, Lang, Mark, OutputFile, Pick, Run, SECTIONS, Script, Seed, acts, goTo, nameOf, notDrawn, tally } from "./parts";

const FILES = ["script", "input", "answer"] as const;
type File = (typeof FILES)[number];

/**
 * One bar, one file, the whole window. Where you are is a path, each step of it
 * a list of the others; the settings are the words of the line at the foot. All
 * that is done now and then is found by name with one key, so it needs no button.
 */
export function Focus({ b }: { b: Bench }) {
  const t = b.open;
  const mod = useModKey();
  const [want, setWant] = useState<File>("script");
  const [finding, setFinding] = useState(false);
  const files = t?.origin === "script" ? FILES : FILES.slice(1);
  const file = files.includes(want) ? want : "input";

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      setFinding((f) => !f);
    } else if (finding) {
      if (e.key === "Escape") setFinding(false);
    } else if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !e.defaultPrevented && t) {
      e.preventDefault();
      b.run([t.id]);
    } else if (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      b.step(e.key === "ArrowDown" ? 1 : -1);
    }
  });
  useEffect(() => {
    const on = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, []);

  if (!t) return <p className="pt-none">Nothing here yet. <TextButton onClick={() => b.add("typed")}>add one</TextButton></p>;
  const busy = b.running.has(t.id);
  const nextBad = b.bad.find((x) => x !== t && b.tests.indexOf(x) > b.i) ?? b.bad.find((x) => x !== t);

  const commands: (MenuOption & { run: () => void })[] = [
    { value: "all", label: "run all", meta: tally(b), run: b.runAll },
    { value: "typed", label: "add one, typed by hand", also: "new test manual", run: () => { b.add("typed"); setWant("input"); } },
    { value: "script", label: "add one, printed by a script", also: "new test generator", run: () => { b.add("script"); setWant("script"); } },
    t.origin === "script"
      ? { value: "hand", label: "type this input by hand", run: () => b.patch(t.id, { origin: "typed" }) }
      : { value: "write", label: "print this input with a script", run: () => { b.patch(t.id, { origin: "script" }); setWant("script"); } },
    ...acts(t, b).map((a) => ({ value: a.id, label: a.label, run: a.run })),
    ...(t.origin === "script" ? [{ value: "seed", label: "pick another seed", also: "random", run: () => b.patch(t.id, { seed: randomSeed() }) }] : []),
    { value: "delete", label: `delete ${nameOf(t, b)}`, also: "remove", run: () => { b.remove([t.id]); toast("Deleted. In the real page this would ask first."); } },
    { value: "down", label: "download the input and the answer", run: () => notDrawn("Downloading") },
    { value: "publish", label: b.edited ? "publish edits" : "open the published problem", meta: PROJECT.code, run: () => (b.edited ? b.published() : notDrawn("The problem's page")) },
    { value: "preview", label: "preview the statement", run: () => notDrawn("The preview") },
    { value: "help", label: "help with scripts", run: () => notDrawn("The help") },
    ...SECTIONS.filter((s) => s !== "Tests").map((s) => ({ value: `to-${s}`, label: `go to ${s}`, run: () => goTo(s) })),
    ...b.tests.map((x) => ({ value: x.id, label: `${b.name(x)}  ${about(x)}`, meta: word(x, b.running.has(x.id)), run: () => b.pick(x.id) })),
  ];

  return (
    <div className="pf">
      <header className="pf-bar">
        <nav className="pf-path" aria-label="Where you are">
          <button type="button" className="pt-pick" onClick={() => notDrawn("The list of projects")}>{PROJECT.name}</button>
          <span aria-hidden>/</span>
          <Pick label="Section" value="Tests" width={190} options={SECTIONS.map((s) => ({ value: s, label: s }))} onChange={goTo} />
          <span aria-hidden>/</span>
          <Popover width={420} trigger={({ open, toggle }) => (
            <button type="button" className="pt-pick pf-now" aria-expanded={open} onClick={toggle}>
              {b.name(t)}<span className="pf-now__what"><About t={t} /></span><span className="pt-pick__caret" aria-hidden>▾</span>
            </button>
          )}>
            {(close) => (
              <MenuPanel value={t.id} searchable searchLabel="find by number or by what it covers" onChoose={(id) => { b.pick(id); close(); }}
                options={b.tests.map((x) => ({ value: x.id, label: `${b.name(x)}  ${about(x)}`, meta: word(x, b.running.has(x.id)) }))} />
            )}
          </Popover>
          {nextBad && <TextButton onClick={() => b.pick(nextBad.id)}>{b.bad.length} failed →</TextButton>}
        </nav>
        <Segmented options={files} value={file} onChange={setWant} />
        <span className="pf-bar__end">
          <span className="mono plain pf-res" data-look={t.look} role="status"><Mark look={t.look} busy={busy} />{t.said && !busy ? t.said : word(t, busy)}</span>
          <Run t={t} b={b} />
        </span>
        <Sweep on={busy} />
      </header>

      <div className="pf-file" data-file={file} key={`${t.id}:${file}`}>
        {file === "script" ? <Script t={t} b={b} /> : file === "input" ? <InputFile t={t} b={b} rows={24} /> : <OutputFile t={t} b={b} rows={24} />}
      </div>

      <Foot t={t} b={b} onFind={() => setFinding(true)} />

      {finding && (
        <div className="pf-find" role="dialog" aria-label="Find a command">
          <button type="button" className="pf-find__off" aria-label="Close" onClick={() => setFinding(false)} />
          <div className="pf-find__box">
            <MenuPanel value="" searchable searchLabel="what do you want to do?" options={commands}
              onChoose={(v) => { setFinding(false); commands.find((c) => c.value === v)!.run(); }} />
            <p className="mono dim plain">{mod}⏎ runs this one · alt ↑ ↓ goes through the set · esc closes</p>
          </div>
        </div>
      )}
    </div>
  );
}

function Foot({ t, b, onFind }: { t: T; b: Bench; onFind: () => void }) {
  return (
    <footer className="pf-foot mono plain">
      {t.origin === "script" && <><Lang t={t} b={b} /><Seed t={t} b={b} /></>}
      <Pick label="Where the answer comes from" value={t.answer} width={250} onChange={(v) => b.patch(t.id, { answer: v as T["answer"] })}
        options={[{ value: "solution", label: "answer from your solution" }, { value: "typed", label: "answer typed by hand" }]} />
      <span className="dim">{size(t.inputBytes)} in, {size(t.outputBytes)} out</span>
      {t.origin === "typed" && <span className="dim">input typed by hand</span>}
      <span className="pf-foot__end">
        <span className="dim">{b.edited ? "Saved, not published" : `${PROJECT.code} is up to date`}</span>
        <button type="button" className="pt-pick" onClick={onFind}>everything else <Keys keys={["mod", "K"]} /></button>
      </span>
    </footer>
  );
}
