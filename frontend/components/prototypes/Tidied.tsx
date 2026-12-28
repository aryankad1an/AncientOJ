"use client";

import { useState, useSyncExternalStore } from "react";
import {
  BarButton, ConfirmButton, PageBar, SectionBar, Segmented, SelectField, TextButton, TextLink, toast,
} from "../ui";
import { ProjectNav } from "../labs/ProjectNav";
import { PublishButton } from "../labs/PublishButton";
import { PublishState } from "../labs/PublishState";
import { TestPanel } from "../labs/TestPanel";
import { TestStrip, type Listed } from "../labs/TestStrip";
import { TABS, starterOf, testNames, type Template } from "@/lib/labs";
import { testState, type Checks, type Publishing, type Stored } from "@/lib/projects";
import { readStored } from "@/lib/drafts";
import { asBuild, asPatch, asTest } from "./asReal";
import { PROJECT, isEmpty, type Bench } from "./model";
import { notDrawn } from "./parts";
import { TidiedTest } from "./TidiedTest";

const FILTERS = ["samples", "failed", "not run"] as const;
type Filter = "all" | (typeof FILTERS)[number];

const STAND_IN = {
  id: "prototype", name: PROJECT.name, owner: "", role: "viewer",
  published: { code: `AOJ-${PROJECT.code}`, approved: false, withdrawn: false, edited: false },
} as unknown as Stored & { published: NonNullable<Stored["published"]> };
const PUBLISHING = { busy: false, blocking: false } as unknown as Publishing;

/** The section list is folded here as its reader left it in Labs. */
const never = () => () => {};
const useFolded = () => useSyncExternalStore(never, () => readStored("aoj:labs:rail") === "shut", () => false);

/**
 * The Tests page in the site's own language: the same bars, strip, boxes and
 * colours, from the same parts. `today` is the page as it stands, on the same
 * tests, to hold the other against.
 */
export function Tidied({ b, today }: { b: Bench; today: boolean }) {
  const kept = useFolded();
  const [folded, setFolded] = useState<boolean | null>(null);
  const shut = folded ?? kept;
  const checks = {
    failed: false,
    retry: () => {},
    report: { ready: !b.bad.length, issues: b.bad.map((t) => ({ level: "error", testId: t.id, section: "tests", where: "", text: "" })) },
  } as unknown as Checks;
  return (
    <div className="lab-project tdy" data-tidied={!today || undefined}>
      <PageBar
        back={{ href: "/prototypes", label: "projects" }}
        end={
          <>
            <Segmented options={["edit", "preview"] as const} value="edit" onChange={(v) => v === "preview" && notDrawn("The preview")} />
            <PublishState project={STAND_IN} behind={b.edited} />
            {(today || b.edited) && (
              <PublishButton published={STAND_IN.published} publishing={PUBLISHING} behind={b.edited}
                onPublish={() => { b.published(); toast("Published, in this prototype only."); }} />
            )}
          </>
        }
      >
        <h1 className="bar__name">{PROJECT.name}</h1>
        <span className="mono dim plain lab-save">Saved</span>
      </PageBar>
      <div className="wsp" data-rail={shut ? "shut" : "open"} data-moved={folded !== null || undefined}>
        <ProjectNav checks={checks} tab="tests" expanded={!shut} onToggle={() => setFolded(!shut)} save="saved" running={false}
          onPick={(id) => id !== "tests" && notDrawn(TABS.find((t) => t.id === id)?.label ?? "The page of checks")} />
        <div className="tabs__panel" role="region" aria-label="Tests"
          /* the files are made up, so there is nowhere to download them from */
          onClickCapture={(e) => {
            if (!(e.target as Element).closest("a.cpane__save")) return;
            e.preventDefault();
            notDrawn("Downloading");
          }}
        >
          <TestSet b={b} today={today} />
        </div>
      </div>
    </div>
  );
}

function TestSet({ b, today }: { b: Bench; today: boolean }) {
  const tests = b.tests.map(asTest);
  const names = testNames(tests);
  const all: Listed[] = tests.map((test, i) => ({
    test, name: names.get(test.id)!, build: asBuild(b.tests[i]), building: b.running.has(test.id), failed: "",
  }));
  const [filter, setFilter] = useState<Filter>("all");
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [last, setLast] = useState("");
  /* what the list was narrowed to stays in it while it is put right */
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const fits = (p: Listed, f: Filter) =>
    f === "all" || (f === "samples" ? p.test.sample : testState(p.build) === (f === "failed" ? "failed" : "waiting"));
  const shown = all.filter((p) => fits(p, filter) || held.has(p.test.id));
  const show = (f: Filter) => {
    setPicked(null);
    setFilter(f);
    setHeld(new Set(f === "all" ? [] : all.filter((p) => fits(p, f)).map((p) => p.test.id)));
  };

  const i = Math.max(0, shown.findIndex((p) => p.test.id === b.at));
  const open: Listed | undefined = shown[i];
  const failing = shown.filter((p) => p !== open && testState(p.build) === "failed");
  const nextFailed = failing.find((p) => shown.indexOf(p) > i) ?? failing[0];
  const running = b.running.size > 0;
  const wait = running && "wait for the run under way to finish";
  const pick = (id: string) => {
    b.pick(id);
    window.scrollTo(0, 0);
    document.querySelector(".tdy .sp__main")?.scrollTo(0, 0);
  };
  const run = (list: Listed[]) => b.run(list.filter((p) => !isEmpty(b.tests.find((t) => t.id === p.test.id)!)).map((p) => p.test.id));
  const add = (origin: "typed" | "script") => {
    show("all");
    const id = b.add(origin);
    b.patch(id, origin === "script" ? { code: starterOf("generator", "cpp20") } : {});
    window.scrollTo(0, 0);
  };

  /* selecting several, as on the page today */
  const picks = picked ? shown.filter((p) => picked.has(p.test.id)) : [];
  const mark = (id: string, range: boolean) => {
    const at = (x: string) => shown.findIndex((p) => p.test.id === x);
    const next = new Set(picks.map((p) => p.test.id));
    if (range) {
      const [from, to] = [at(last) < 0 || !picked ? i : at(last), at(id)].sort((x, y) => x - y);
      shown.slice(from, to + 1).forEach((p) => next.add(p.test.id));
    } else if (!next.delete(id)) next.add(id);
    setLast(id);
    setPicked(next.size ? next : null);
  };
  const markAll = () => setPicked(new Set(picks.length === shown.length ? [] : shown.map((p) => p.test.id)));
  const none = !picks.length && "select a test first";

  const [own, setOwn] = useState<Template[]>([]);
  const count = (f: Filter) => all.filter((p) => fits(p, f)).length;
  const these = shown.length === 1 ? "run this one" : `run these ${shown.length}`;
  const failedNext = nextFailed && <TextButton onClick={() => pick(nextFailed.test.id)}>next failed →</TextButton>;
  const narrow = (
    <SelectField
      value={filter === "all" ? "" : filter}
      options={FILTERS}
      labels={Object.fromEntries(FILTERS.map((f) => [f, `${f} · ${count(f)}`]))}
      noneLabel={`${today ? "all tests" : "all"} · ${all.length}`}
      width={180}
      onChange={(v) => show((v || "all") as Filter)}
    />
  );

  return (
    <>
      <SectionBar
        label="Tests"
        meta={b.running.size > 1 ? "running…" : `${b.passed} of ${all.length} passed`}
        actions={
          today ? (
            <>
              <TextLink href="/help/scripts">help with scripts</TextLink>
              {failedNext}
              {filter !== "all" && shown.length > 0 && <TextButton onClick={() => run(shown)} disabled={wait}>{these}</TextButton>}
              {narrow}
              <BarButton on onClick={() => run(all)} disabled={wait}>{b.running.size > 1 ? "running…" : "run all"}</BarButton>
            </>
          ) : (
            <>
              {failedNext}
              {narrow}
              <BarButton onClick={() => run(shown)} disabled={wait || (!shown.length && "no test is shown")}>
                {b.running.size > 1 ? "running…" : filter === "all" || !shown.length ? "run all" : these}
              </BarButton>
            </>
          )
        }
      />
      <div className="tst">
        <TestStrip
          tests={shown}
          at={open?.test.id ?? ""}
          onPick={pick}
          picked={picked}
          onMark={mark}
          onMarkAll={markAll}
          onMarkDone={() => setPicked(null)}
          beside={(picks.find((p) => p.test.id === last) ?? picks.at(-1))?.test.id ?? ""}
          actions={
            <>
              <span className="mono tpicks__n" role="status">{picks.length}<span> selected</span></span>
              <BarButton hush onClick={markAll}>{picks.length === shown.length ? "none" : "all"}</BarButton>
              <BarButton hush disabled={none} onClick={() => notDrawn("Downloading")}>download</BarButton>
              <ConfirmButton hush align="start" disabled={none} confirm="delete" detail="This cannot be undone."
                question={picks.length === 1 ? `Delete ${picks[0].name}?` : `Delete ${picks.length} tests?`}
                onConfirm={() => { b.remove(picks.map((p) => p.test.id)); setPicked(null); }}>delete</ConfirmButton>
              <BarButton hush label="stop selecting" onClick={() => setPicked(null)}>✕</BarButton>
            </>
          }
          end={
            <>
              {today ? (
                <>
                  <BarButton onClick={() => add("typed")} title="add a test and type its input">+ typed</BarButton>
                  <BarButton onClick={() => add("script")} title="add a test whose input a script prints">+ script</BarButton>
                </>
              ) : (
                /* one like the open test: the switch over its input is where the other kind is chosen */
                <BarButton onClick={() => add(open?.test.origin === "script" ? "script" : "typed")} title="add a test after the last">+ add</BarButton>
              )}
              <BarButton onClick={() => setPicked(picked ? null : new Set())} pressed={!!picked} on={!!picked}
                title="select tests, to download or delete them together">select</BarButton>
            </>
          }
        />
        <div className="tst__open">
          {!open ? (
            <p role="status" className="mono dim plain tst__empty">
              {filter === "failed" ? "No test has failed." : filter === "not run" ? "Every test has been run." : "There is no test here."}{" "}
              {filter !== "all" && <TextButton onClick={() => show("all")}>show all</TextButton>}
            </p>
          ) : today ? (
            <TestPanel
              {...open}
              slot="prototype:test"
              files="/prototypes"
              locked={running}
              full={false}
              hasSolution
              checker="your own C++20 checker"
              templates={{ kind: "generator", own, keep: setOwn }}
              onChange={(p) => b.patch(open.test.id, asPatch(p))}
              onScript={() => {}}
              onRun={() => run([open])}
              onCopy={() => b.add("typed", b.tests.find((t) => t.id === open.test.id))}
              onRemove={() => b.remove([open.test.id])}
              onSolution={() => notDrawn("The solution")}
              onValidator={() => notDrawn("The validator")}
              onChecker={() => notDrawn("The checker")}
            />
          ) : (
            <TidiedTest
              {...open}
              locked={running}
              own={own}
              onChange={(p) => b.patch(open.test.id, asPatch(p))}
              onRun={() => run([open])}
              onCopy={() => b.add("typed", b.tests.find((t) => t.id === open.test.id))}
              onRemove={() => b.remove([open.test.id])}
            />
          )}
        </div>
      </div>
    </>
  );
}
