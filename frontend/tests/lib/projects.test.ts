import buildEdits from "@/data/build-edits.json";
import { graphFetch } from "../graph";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { test as newTest, starterOf, isWritten } from "@/lib/labs";
import { reason } from "@/lib/api";
import type { Stored, TestBuild } from "@/lib/projects/api";
import {
  attachFile,
  detachFile,
  choose,
  duplicateProject,
  loadShelf,
  useProjects,
  flush,
  loadProject,
  patchProject,
  removeProject,
  resetProjects,
  savedProject,
  sync,
  useSaving,
  useTyped,
  KEEP_AFTER,
  type SaveState,
} from "@/lib/projects/store";
import { mergeEdits, withPart } from "@/lib/projects/merge";
import { hasDraft } from "@/lib/projects/drafts";
import { FILES } from "@/lib/files";
import { attachPictures } from "@/lib/projects/pictures";
import { publish, usePublish } from "@/lib/projects/publish";
import { indexedTerms, KEPT_MOST, keep, keptOf } from "@/lib/projects/kept";
import { useReadiness, foundIn } from "@/lib/projects/readiness";
import { placedFiles, toChecker, toProblem } from "@/lib/projects/rules";
import { spans } from "@/lib/markdown";
import { POLL_EVERY, POLL_FIRST, readBuild, resetBuilds, startBuild, useBuild } from "@/lib/projects/build";
import { blankProject, later, profile, reader } from "../things";
import { act, renderHook } from "@testing-library/react";

const stored = (): Stored => ({
  ...blankProject("hist"),
  id: "p1",
  title: "",
  owner: "ann",
  role: "owner",
  done: 0,
  of: 8,
  published: null,
  revision: 1,
});

type Sent = { operation: string; id?: string; body: unknown };

/** The API, answering each call from `reply`; every call is kept in `sent`. */
function server(reply: (s: Sent) => Promise<Response> | Response) {
  const sent: Sent[] = [];
  vi.stubGlobal(
    "fetch",
    graphFetch(({ operationName, variables }) => {
      const s = { operation: operationName, id: "id" in variables ? variables.id : undefined,
        body: "patch" in variables ? variables.patch : undefined };
      sent.push(s);
      return reply(s);
    }),
  );
  return sent;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const saved = (revision: number) => json({ revision, updated: "2026-12-16T00:00:00Z" });

beforeEach(() => {
  resetProjects();
  resetBuilds();
  localStorage.clear();
  vi.useFakeTimers();
});

async function opened() {
  server(() => json(stored()));
  await loadProject("p1");
}

describe("saving a project", () => {
  it("sends a second patch only once the first is answered", async () => {
    await opened();
    let answer!: (r: Response) => void;
    const sent = server(
      (s) => (s.body as { name: string }).name === "a" ? new Promise((r) => (answer = r)) : saved(3),
    );
    patchProject("p1", { name: "a" });
    const first = flush("p1");
    await vi.advanceTimersByTimeAsync(0);
    patchProject("p1", { name: "b" });
    const second = flush("p1");
    await vi.advanceTimersByTimeAsync(0);
    expect(sent.map((s) => (s.body as { name: string }).name)).toEqual(["a"]);
    answer(saved(2));
    await Promise.all([first, second]);
    expect(sent.map((s) => (s.body as { name: string }).name)).toEqual(["a", "b"]);
  });

  it("keeps what was typed while the project loaded on top of what came back", async () => {
    let answer!: (r: Response) => void;
    server(() => new Promise((r) => (answer = r)));
    const loading = loadProject("p1");
    patchProject("p1", { name: "typed" });
    answer(json(stored()));
    await loading;
    const sent = server(() => saved(2));
    await flush("p1");
    expect(sent[0].body).toEqual({ name: "typed" });
  });
});

describe("the preview", () => {
  const built = (b: Partial<TestBuild>): TestBuild => ({
    id: "t",
    stale: false,
    staleValid: false,
    staleVerdict: false,
    input: "",
    inputBytes: 0,
    answer: null,
    answerBytes: 0,
    output: null,
    outputBytes: 0,
    valid: true,
    fault: null,
    verdict: null,
    message: null,
    ms: 0,
    memoryKb: 0,
    ...b,
  });

  it("prints a scripted sample as its build printed it, and leaves out one never built or too long", () => {
    const ran = newTest({ id: "s1", origin: "script", sample: true });
    const unbuilt = newTest({ id: "s2", origin: "script", sample: true });
    const long = newTest({ id: "s3", origin: "script", sample: true });
    const typed = newTest({ id: "m1", sample: true, input: "3\n", answer: "custom", expected: "6\n" });
    const p = { ...stored(), tests: [ran, unbuilt, long, typed] };
    const page = toProblem(p, "AOJ-NEW", "ann", {
      s1: built({ id: "s1", input: "2\n1 2\n", answer: "3\n" }),
      s3: built({ id: "s3", input: "9 9", inputBytes: 90_000, answer: "1" }),
    });
    expect(page.samples.map((s) => [s.input, s.output])).toEqual([
      ["2\n1 2", "3"],
      ["3", "6"],
    ]);
  });

  it("names the archive as the source unless the setter names another", () => {
    const origin = (o: string) => toProblem({ ...stored(), meta: { ...stored().meta, origin: o } }, "AOJ-NEW", "ann", {}).origin;
    expect(stored().meta.origin).toBe("AncientOJ");
    expect(origin("  ")).toEqual(origin("AncientOJ"));
    expect(origin("Ulm Local Contest, 2003")).toEqual(spans("Ulm Local Contest, 2003"));
  });

  it("compares reals within the setter's tolerance, and a checker no longer shipped as tokens", () => {
    const checker = (builtin: string, eps = "1e-6") =>
      toChecker({ ...stored(), checker: { ...stored().checker, builtin, eps } });
    expect(checker("rcmp", " 1e-4 ")).toEqual({ kind: "float", eps: "1e-4" });
    expect(checker("rcmp6")).toEqual({ kind: "tokens" });
    expect(checker("wcmp")).toEqual({ kind: "tokens" });
  });
});

it("does not duplicate the old server version when a save fails", async () => {
  await opened();
  const sent = server(() => json({ detail: "not saved" }, 422));
  patchProject("p1", { name: "edited" });
  await expect(duplicateProject("p1")).rejects.toThrow("not saved");
  expect(sent.map(s => s.operation)).toEqual(["patchProject"]);
});

it("holds what is saved while it is being published as an edit still to publish", async () => {
  await opened();
  const going = later<Response>();
  const built = { state: "done", tests: stored().tests.map((t) => ({ id: t.id, stale: false })) };
  const answer = (published: () => Response | Promise<Response>) => server((s) =>
    s.operation === "publishProject" ? published()
      : s.operation === "projectBuild" ? json(built)
        : s.operation === "project" ? json(savedProject("p1")) : saved(2));
  answer(() => going.promise);
  const publishing = publish("p1");
  await vi.advanceTimersByTimeAsync(0);
  patchProject("p1", { name: "late" });
  await flush("p1");
  going.answer(json({ code: "AOJ-P001", approved: false }));
  await publishing;
  expect(savedProject("p1")!.published).toMatchObject({ code: "AOJ-P001", edited: true });

  answer(() => json({ code: "AOJ-P001", approved: false }));
  await publish("p1");
  expect(savedProject("p1")!.published!.edited).toBe(false);
});

it("places a picture by the name it was kept under, not the one it was sent with", async () => {
  await opened();
  // the browser cannot decode a picture here, and says so as it would of a broken one
  vi.stubGlobal("Image", class { onerror = () => {}; set src(_: string) { this.onerror(); } });
  vi.useRealTimers();
  server(() => json({ id: "f1", revision: 2, name: "tree-2.png", url: "/f1", bytes: 1, w: 0, h: 0 }));
  const got = await attachPictures(stored(), [new File(["x"], "tree.png", { type: "image/png" })]);
  expect(got).toEqual({ names: ["tree-2.png"], saved: [] });

  // one short of as many as a project keeps, there is room for the first of two
  const files = Array.from({ length: FILES.maxFiles - 1 }, (_, i) => ({ id: `f${i}`, name: `${i}.png`, type: "image/png", bytes: 1, w: 1, h: 1, added: "", url: "" }));
  const two = ["a.png", "b.png"].map((name) => new File(["x"], name, { type: "image/png" }));
  expect(await attachPictures({ ...stored(), files }, two)).toMatchObject({ names: ["tree-2.png"], error: "a project keeps 30 pictures at most: remove one first" });
});

it("tells the pictures the statement places from those it does not have", () => {
  const p = stored();
  const doc = { ...p.doc, statement: "![](a.png)\n\n![](b.png)\n\n![](b.png)", notes: "![](a.png)" };
  const files = [{ id: "f", name: "a.png", type: "image/png", bytes: 1, w: 1, h: 1, added: "", url: "/a" }];
  expect(placedFiles({ ...p, doc, files })).toEqual(new Set(["a.png"]));
});

it("takes no report from before a build for one of the project after it", async () => {
  let ready = true;
  const again = later<Response>();
  server(() => (ready ? json({ ready, issues: [] }) : again.promise));
  const project = stored();
  type Props = { running: boolean; save?: SaveState };
  const hook = renderHook(({ running, save = "saved" }: Props) => useReadiness(project, save, running),
    { initialProps: { running: false, save: "unsaved" } as Props });
  await act(() => vi.advanceTimersByTimeAsync(0));
  // opened with edits not saved yet, it says how the saved project stands, and that it is about that
  expect([hook.result.current.fresh, hook.result.current.report?.ready]).toEqual([false, true]);
  hook.rerender({ running: false });
  expect(hook.result.current.fresh).toBe(true);

  // the build changes what is ready and not the revision
  ready = false;
  hook.rerender({ running: true });
  hook.rerender({ running: false });
  expect([hook.result.current.fresh, hook.result.current.report?.ready]).toEqual([false, true]);
  await act(async () => again.answer(json({ ready, issues: [] })));
  expect([hook.result.current.fresh, hook.result.current.report?.ready]).toEqual([true, false]);
});

it("clears the previous account's projects and ignores a late response", async () => {
  reader(profile());
  const pending = later<Response>();
  server(() => pending.promise);
  const loading = loadShelf();
  reader(profile({ username: "bob" }));
  pending.answer(json([stored()]));
  await loading;
  const shelf = renderHook(() => useProjects(false));
  expect(shelf.result.current.items).toEqual([]);
});

it("takes a removed project off the shelf with the edits kept of it, and neither when it could not be removed", async () => {
  await opened();
  patchProject("p1", { name: "typed" });
  await act(() => vi.advanceTimersByTimeAsync(KEEP_AFTER));
  server(() => json([stored()]));
  await loadShelf();
  const shelf = renderHook(() => useProjects(false));
  expect(shelf.result.current.items).toMatchObject([{ id: "p1", unsaved: true }]);

  server(() => json({ detail: "unpublish it first" }, 409));
  await expect(removeProject("p1")).rejects.toThrow("unpublish it first");
  expect(shelf.result.current.items).toHaveLength(1);
  expect(hasDraft("p1")).toBe(true);

  server(() => new Response(null, { status: 204 }));
  await act(() => removeProject("p1"));
  expect(shelf.result.current.items).toEqual([]);
  expect(hasDraft("p1")).toBe(false);
  expect(savedProject("p1")).toBeNull();
});

it("says why the shelf could not be read, and reads it when asked again", async () => {
  server(() => json({ detail: "labs is away" }, 503));
  const shelf = renderHook(() => useProjects());
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(shelf.result.current).toMatchObject({ state: "failed", reason: "labs is away" });
  server(() => json([stored()]));
  await act(() => shelf.result.current.reload());
  expect(shelf.result.current).toMatchObject({ state: "ready", reason: "", items: [{ id: "p1" }] });
});

it("does not put a save answered after the account changed on the next one's shelf", async () => {
  reader(profile());
  await opened();
  const late = later<Response>();
  server(() => late.promise);
  patchProject("p1", { name: "ann's" });
  const saving = flush("p1");
  const refused = expect(saving).rejects.toThrow("the signed-in account changed");
  await vi.advanceTimersByTimeAsync(0);
  reader(profile({ username: "bob" }));
  late.answer(saved(2));
  await refused;
  expect(renderHook(() => useProjects(false)).result.current.items).toEqual([]);
  expect(savedProject("p1")).toBeNull();
});

it("keeps the unsaved edits of a setter who lost the project, and lets a viewer type nothing", async () => {
  await opened();
  const typed = renderHook(() => useTyped("p1"));
  act(() => patchProject("p1", { name: "typed" }));
  server((s) => s.operation === "patchProject" ? json({ detail: "conflict" }, 409)
    : json({ ...stored(), role: "viewer", revision: 2, name: "theirs" }));
  // as every button words it
  expect(await act(() => flush("p1").catch(reason))).toBe("You no longer have edit access to this project.");
  expect(typed.result.current?.name).toBe("typed");
  expect(renderHook(() => useSaving("p1")).result.current.save)
    .toEqual({ failed: "You no longer have edit access to this project." });
  server(() => json({ detail: "there is no such project" }, 404));
  expect(await act(() => flush("p1").catch(reason))).toBe("The project was deleted, or you no longer write it.");
  expect(typed.result.current?.name).toBe("typed");
  server(() => json({ ...stored(), role: "viewer", name: "theirs" }));

  act(() => resetProjects());
  await act(() => loadProject("p1"));
  act(() => patchProject("p1", { name: "typed" }));
  expect(typed.result.current?.name).toBe("theirs");
});

it("sends nothing until every part two people changed is picked, however many saves came between", async () => {
  await opened();
  patchProject("p1", { name: "mine", solution: { ...stored().solution, code: "mine" } });
  const theirs = { ...stored(), revision: 2, name: "theirs" };
  server(() => json(theirs));
  await sync("p1");
  // a later save clashes elsewhere, and the first clash still stands
  server(() => json({ ...theirs, revision: 3, solution: { ...stored().solution, code: "theirs" } }));
  await sync("p1");
  const saving = renderHook(() => useSaving("p1"));
  const typed = renderHook(() => useTyped("p1"));
  expect(saving.result.current.clashes.map((c) => c.what)).toEqual(["project name", "solution"]);

  const sent = server(() => saved(4));
  expect(await act(() => flush("p1").catch(reason))).toBe("Pick whose project name, solution to keep first.");
  expect(sent).toEqual([]);
  act(() => choose("p1", saving.result.current.clashes[0], "theirs"));
  act(() => choose("p1", saving.result.current.clashes[1], "mine"));
  expect(typed.result.current).toMatchObject({ name: "theirs", solution: { code: "mine" } });
  await act(() => flush("p1"));
  expect(sent.map((s) => s.body)).toEqual([{ solution: { ...stored().solution, code: "mine" } }]);
  expect(saving.result.current).toMatchObject({ save: "saved", clashes: [] });
});

it("ignores an older build read and resumes polling after a transient error", async () => {
  const pending = later<Response>();
  const build = (state: string) => json({ state, tests: [], done: 0, of: 1 });
  let reads = 0;
  const sent = server(s => {
    if (s.operation === "buildProject") return build("running");
    if (++reads === 1) return pending.promise;
    return reads === 2 ? json({ detail: "busy" }, 503) : build("done");
  });
  const initial = readBuild("p1");
  await Promise.all([startBuild("p1"), startBuild("p1")]);
  pending.answer(build("idle"));
  await initial;
  const hook = renderHook(() => useBuild("p1"));
  expect(hook.result.current.running).toBe(true);
  await act(() => vi.advanceTimersByTimeAsync(POLL_EVERY));
  expect(hook.result.current.error).toBe("busy");
  await act(() => vi.advanceTimersByTimeAsync(POLL_EVERY));
  expect(hook.result.current.build.state).toBe("done");
  expect(sent.map(s => s.operation)).toEqual([
    "projectBuild", "buildProject", "buildProgress", "buildProgress", "projectBuild",
  ]);
});

it("agrees with Labs about which edits and undos need a rebuild", async () => {
  const base = stored();
  const project = { ...base, validator: { ...base.validator, on: true }, tests: [newTest({ id: "a" }), newTest({ id: "b" })] };
  server(({ operation }) => operation === "project" ? json(project)
    : json({ state: "done", tests: [{ id: "a", stale: false, verdict: "AC" }] }));
  await loadProject("p1");
  await readBuild("p1");
  const hook = renderHook(() => useBuild("p1"));
  const { tests, meta, doc, checker, solution, validator } = project;
  const original = { tests, meta, doc, checker, solution, validator };
  for (const { path, value, stale } of buildEdits) {
    const next = structuredClone(original);
    if (path === "/tests") next.tests.reverse();
    else {
      const keys = path.slice(1).split("/");
      const last = keys.pop()!;
      const parent = keys.reduce<object>((obj, key) => Reflect.get(obj, key), next);
      expect(parent, path).toHaveProperty(last);
      Reflect.set(parent, last, value);
    }
    act(() => patchProject("p1", next));
    expect(hook.result.current.tests.a.stale, path).toBe(stale);
    act(() => patchProject("p1", original));
    expect(hook.result.current.tests.a.stale, path).toBe(false);
  }
});

it("calls a test stale from the edit that decides it, and good again once that is undone", async () => {
  const built = (id: string, stale: boolean) => ({ id, stale, verdict: "AC" });
  const project = { ...stored(), tests: [newTest({ id: "a", input: "1" }), newTest({ id: "b", input: "2" })] };
  let stale = false;
  let reply = () => json({ state: "done", tests: [built("a", stale), built("b", stale)] });
  server(({ operation }) =>
    operation === "project" ? json(project) : operation === "patchProject" ? saved(2) : reply());
  await loadProject("p1");
  await readBuild("p1");
  const hook = renderHook(() => useBuild("p1"));
  const said = () => Object.values(hook.result.current.tests).map((t) => t.stale);
  const checker = (code: string) => act(() => patchProject("p1", { checker: { ...project.checker, code } }));

  checker("mine");
  expect(said()).toEqual([true, true]);
  // a read that Labs answers before the edit is saved does not take it back
  await act(() => readBuild("p1"));
  expect(said()).toEqual([true, true]);
  await act(() => flush("p1"));
  stale = true;
  await act(() => readBuild("p1"));
  expect(said()).toEqual([true, true]);
  checker(project.checker.code);
  expect(said()).toEqual([false, false]);

  // one test's own edit is no other's, and its note decides nothing
  act(() => patchProject("p1", { tests: [{ ...project.tests[0], input: "3" }, { ...project.tests[1], note: "why" }] }));
  expect(said()).toEqual([true, false]);
  // Labs has the last word once everything is saved: here a co-author built it again
  await act(() => flush("p1"));
  act(() => patchProject("p1", { tests: [{ ...project.tests[0], input: "3" }, { ...project.tests[1], input: "4" }] }));
  await act(() => flush("p1"));
  reply = () => json({ state: "done", tests: [built("a", false), built("b", true)] });
  await act(() => readBuild("p1"));
  expect(said()).toEqual([false, true]);
});

it("brings back what an earlier run made of a test once it is as it was then, whatever has been run since", async () => {
  const project = { ...stored(), tests: [newTest({ id: "a", input: "1" }), newTest({ id: "b", input: "2" })] };
  let made: object = {};
  server(({ operation }) =>
    operation === "project" ? json(project) : operation === "patchProject" ? saved(2)
      : json({ state: "done", ...made, tests: ["a", "b"].map((id) => ({ id, stale: false, staleValid: false, staleVerdict: false, valid: true, answer: "1", verdict: "AC", ...made })) }));
  await loadProject("p1");
  await readBuild("p1");
  const hook = renderHook(() => useBuild("p1"));
  const checker = async (code: string) => {
    act(() => patchProject("p1", { checker: { ...project.checker, code } }));
    await act(() => flush("p1"));
  };
  const said = () => Object.values(hook.result.current.tests).map((t) => (t.stale ? "stale" : t.verdict));

  await checker("strict");
  made = { verdict: "WA" };
  await act(() => readBuild("p1"));
  expect(said()).toEqual(["WA", "WA"]);
  await checker(project.checker.code);
  expect(said()).toEqual(["AC", "AC"]);
  await checker("strict");
  expect(said()).toEqual(["WA", "WA"]);

  // a run that came to nothing is not one to go back to, and what stopped it goes with it
  await checker("broken");
  made = { state: "failed", message: "", verdict: null };
  await act(() => readBuild("p1"));
  expect(hook.result.current.build.state).toBe("failed");
  await checker("strict");
  expect([hook.result.current.build.state, ...said()]).toEqual(["done", "WA", "WA"]);
  await checker("broken");
  expect(hook.result.current.build.state).toBe("failed");

  // Labs, which ran another version last, wants these run again: the page says how they stand instead
  await checker(project.checker.code);
  const issue = (testId: string) => ({ level: "error" as const, code: "run", testId, section: "tests", where: testId, text: "changed since it was last run" });
  const report = { ready: false, issues: [issue("a"), issue("b")] };
  expect(foundIn(report, project.tests, hook.result.current.tests)).toEqual([]);
  await checker("strict");
  expect(foundIn(report, project.tests, hook.result.current.tests)).toMatchObject([{ where: "T1, T2", text: expect.stringContaining("checker returned false") }]);
});

it("keeps no more results than there is room for, and lets the longest unused go first", () => {
  const project = { ...stored(), tests: [newTest({ id: "a", input: "1" })] };
  const at = (code: string) => indexedTerms({ ...project, solution: { ...project.solution, code } }).get("a")!;
  const result = { id: "a", stale: false, staleValid: false, staleVerdict: false, input: "x".repeat(KEPT_MOST * 0.4), inputBytes: 1,
    answer: "1", answerBytes: 1, output: null, outputBytes: 0, valid: true, fault: null, verdict: "AC", message: null, ms: 1, memoryKb: 1 };
  keep("p1", at("one"), result);
  keep("p1", at("two"), result);
  keptOf("p1", "a", at("one"));
  keep("p1", at("three"), result);
  expect(["one", "two", "three"].map((c) => !!keptOf("p1", "a", at(c)))).toEqual([true, false, true]);
});

it("polls just the counters until the report is ready and stops after loading it", async () => {
  let polls = 0;
  const sent = server(({ operation }) => {
    if (operation === "buildProject") return json({ state: "running", tests: [{ id: "old" }] });
    if (operation === "buildProgress") {
      polls++;
      return json({ state: polls < 2 ? "running" : "done", done: polls, of: 2 });
    }
    return json({ state: "done", tests: [{ id: "new" }] });
  });
  await startBuild("p1");
  const hook = renderHook(() => useBuild("p1"));
  // asked soon after it starts, and then less often
  await act(() => vi.advanceTimersByTimeAsync(POLL_FIRST));
  expect(hook.result.current.build.done).toBe(1);
  expect(hook.result.current.tests.old.id).toBe("old");
  await act(() => vi.advanceTimersByTimeAsync(POLL_EVERY * 3));
  expect(hook.result.current.tests.new.id).toBe("new");
  expect(sent.map(s => s.operation)).toEqual(["buildProject", "buildProgress", "buildProgress", "projectBuild"]);
});

it("ignores a delayed read and error after a newer save", async () => {
  const slow = later<Response>();
  const stale = later<Response>();
  server(() => slow.promise);
  const first = loadProject("p1");
  server(() => stale.promise);
  const second = loadProject("p1");
  await opened();
  server(() => saved(2));
  patchProject("p1", { name: "current" });
  await flush("p1");
  slow.answer(json(stored()));
  stale.answer(json({ detail: "gone" }, 404));
  await Promise.all([first, second]);
  expect(savedProject("p1")).toMatchObject({ revision: 2, name: "current" });
});

it("checks only samples for the display limit and finds issues by ID after reorder", () => {
  const project = stored();
  const ordinary = newTest({ input: "x".repeat(1025), sample: false });
  project.tests = [newTest({ input: "1", sample: true }), ordinary];
  const issue = { level: "error" as const, section: "tests", where: "second row", code: "run", testId: ordinary.id, text: "run it" };
  const report = { ready: false, issues: [issue] };
  const checks = { report, fresh: true, failed: false, retry: vi.fn() };
  const { result, rerender } = renderHook(() => usePublish(project, checks, {}, vi.fn()));
  expect(result.current.blocking).toBe(0);
  project.tests.reverse();
  expect(foundIn(report, project.tests)[0]).toMatchObject({ test: 0, where: "T1" });
  ordinary.sample = true;
  rerender();
  expect(result.current.blocking).toBe(1);
  ordinary.input = "x".repeat(1024);
  rerender();
  expect(result.current.blocking).toBe(0);
});

it("treats a helper above an unchanged generator as user code", () => {
  const starter = starterOf("generator", "cpp20");
  expect(isWritten("generator", "cpp20", starter)).toBe(false);
  expect(isWritten("generator", "cpp20", "const int MY_LIMIT = 127;\n" + starter)).toBe(true);
});

it("serializes file changes with saves and advances the local revision", async () => {
  await opened();
  const seen: number[] = [];
  vi.stubGlobal("fetch", graphFetch(({ operationName, variables }) => {
    if (operationName === "patchProject") {
      seen.push(variables.revision);
      return saved(variables.revision + 1);
    }
    return json(operationName === "uploadProjectFile" ? { id: "f", name: "pic", revision: 2 } : 4);
  }));
  const upload = attachFile("p1", { name: "pic", type: "image/png", data: "data:,YWJj", w: 1, h: 1 });
  patchProject("p1", { name: "first" });
  await Promise.all([upload, flush("p1")]);
  expect(savedProject("p1")?.files).toHaveLength(1);
  await detachFile("p1", "f");
  patchProject("p1", { name: "second" });
  await flush("p1");
  expect(seen).toEqual([2, 4]);
  expect(savedProject("p1")).toMatchObject({ files: [], revision: 5 });
});

describe("two editors' work on one project", () => {
  const [a, b, c] = ["a", "b", "c"].map((id) => newTest({ id, input: id }));
  const at = (tests: Stored["tests"]): Stored => ({ ...stored(), tests });
  const ids = (tests?: Stored["tests"]) => tests?.map((t) => t.id).join("");

  it("keeps different fields of the statement, and a program with its language", () => {
    const base = stored();
    const theirs = { ...base, doc: { ...base.doc, input: "One integer n" }, solution: { ...base.solution, lang: "java21" } };
    const { patch, clashes } = mergeEdits(base, { doc: { ...base.doc, output: "2n" } }, theirs);
    expect(clashes).toEqual([]);
    expect(patch.doc).toMatchObject({ input: "One integer n", output: "2n" });
    expect(mergeEdits(base, { solution: { ...base.solution, code: "mine" } }, theirs).clashes).toMatchObject([{ what: "solution" }]);
  });

  it("keeps edits, additions, deletions and moves of different tests", () => {
    const [mine, theirs] = ["m", "t"].map((id) => newTest({ id }));
    const { patch, clashes } = mergeEdits(at([a, b, c]), { tests: [{ ...c, note: "last" }, a, mine] }, at([{ ...a, note: "first" }, theirs, b, c]));
    expect(clashes).toEqual([]);
    expect(ids(patch.tests)).toBe("catm");
    expect(patch.tests?.map((t) => t.note)).toEqual(["last", "first", "", ""]);
  });

  it.each([
    ["the same test", [{ ...a, input: "mine" }, b, c], [{ ...a, input: "theirs" }, b, c], "T1"],
    ["a test one of them deleted", [a, c], [a, { ...b, input: "theirs" }, c], "T2"],
    ["the order, in two ways", [b, a, c], [a, c, b], "order of the tests"],
  ])("leaves %s to the setter", (_, mine, theirs, clash) =>
    expect(mergeEdits(at([a, b, c]), { tests: mine }, at(theirs)).clashes).toMatchObject([{ what: clash }]));

  it("puts the tests in the order picked, and leaves one added since where it is", () => {
    const added = newTest({ id: "n" });
    const [clash] = mergeEdits(at([a, b, c]), { tests: [b, a, c] }, at([a, c, b])).clashes;
    expect(ids(withPart(at([b, added, a, c]), clash, clash.theirs).tests)).toBe("ancb");
  });

  it("does not guess between tests that share an id", () => {
    const twins = [a, { ...a, input: "other" }];
    const { patch, clashes } = mergeEdits(at([a]), { tests: twins }, at([a, b]));
    expect(clashes).toMatchObject([{ what: "tests", mine: twins, theirs: [a, b] }]);
    expect(patch.tests).toEqual(twins);
  });
});
