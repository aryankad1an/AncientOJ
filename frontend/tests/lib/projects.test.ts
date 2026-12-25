import { graphFetch } from "../graph";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { test as newTest } from "@/lib/labs";
import { blankProject } from "@/lib/projects/model";
import type { Stored, TestBuild } from "@/lib/projects/api";
import {
  SAVE_AFTER,
  duplicateProject,
  loadShelf,
  useProjects,
  useProject,
  flush,
  loadProject,
  patchProject,
  resetProjects,
  savedProject,
  useSaveState,
} from "@/lib/projects/store";
import { attachPictures } from "@/lib/projects/pictures";
import { publish } from "@/lib/projects/publish";
import { useReadiness } from "@/lib/projects/readiness";
import { placedFiles, toChecker, toProblem } from "@/lib/projects/rules";
import { spans } from "@/lib/markdown";
import { POLL_EVERY, POLL_FIRST, readBuild, resetBuilds, startBuild, useBuild } from "@/lib/projects/build";
import { later, profile, reader } from "../things";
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
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

async function opened() {
  server(() => json(stored()));
  await loadProject("p1");
}

describe("saving a project", () => {
  it("sends the edits of one pause as one patch, once typing stops", async () => {
    await opened();
    const sent = server(() => saved(2));
    patchProject("p1", { name: "a" });
    vi.advanceTimersByTime(SAVE_AFTER - 1);
    patchProject("p1", { meta: { ...stored().meta, title: "T" } });
    vi.advanceTimersByTime(SAVE_AFTER - 1);
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ operation: "patchProject", id: "p1" });
    expect(sent[0].body).toMatchObject({ name: "a", meta: { title: "T" } });
  });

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

  it("keeps a failed patch, says why, and sends it under the next edit", async () => {
    await opened();
    const { result } = renderHook(() => useSaveState("p1"));
    let sent = server(() => json({ detail: "the project is over 8 MB" }, 413));
    patchProject("p1", { name: "a" });
    await expect(flush("p1")).rejects.toThrow("the project is over 8 MB");
    expect(result.current).toEqual({ failed: "the project is over 8 MB" });

    sent = server(() => saved(2));
    patchProject("p1", { tests: [] });
    await flush("p1");
    expect(sent[0].body).toEqual({ name: "a", tests: [] });
    expect(result.current).toBe("saved");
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

it("saves the pending edit when leaving before the debounce", async () => {
  await opened();
  const sent = server(() => saved(2));
  const project = renderHook(() => useProject("p1"));
  act(() => patchProject("p1", { name: "edited" }));
  project.unmount();
  await vi.advanceTimersByTimeAsync(0);
  expect(sent.map(s => s.body)).toEqual([{ name: "edited" }]);
});

it("holds what is typed while it is being published as an edit still to publish", async () => {
  await opened();
  const going = later<Response>();
  const built = { state: "done", tests: stored().tests.map((t) => ({ id: t.id, stale: false })) };
  const answer = (published: () => Response | Promise<Response>) => server((s) =>
    s.operation === "publishProject" ? published()
      : s.operation === "projectBuild" ? json(built)
        : s.operation === "project" ? json(stored()) : saved(2));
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
  server(() => json({ id: "f1", name: "tree-2.png", url: "/f1", bytes: 1, w: 0, h: 0 }));
  const got = await attachPictures(stored(), [new File(["x"], "tree.png", { type: "image/png" })]);
  expect(got).toEqual({ names: ["tree-2.png"], saved: [] });
});

it("names each picture the statement places once, however often it does", () => {
  const p = stored();
  const doc = { ...p.doc, statement: "![](a.png)\n\n![](b.png)\n\n![](b.png)", notes: "![](a.png)" };
  const files = [{ id: "f", name: "a.png", type: "image/png", bytes: 1, w: 1, h: 1, added: "", url: "/a" }];
  expect(placedFiles({ ...p, doc, files })).toEqual({ used: new Set(["a.png"]), missing: new Set(["b.png"]) });
});

it("takes no report from before a build for one of the project after it", async () => {
  let ready = true;
  const again = later<Response>();
  server(() => (ready ? json({ ready, issues: [] }) : again.promise));
  const project = stored();
  const hook = renderHook(({ running }) => useReadiness(project, "saved", running), { initialProps: { running: false } });
  await act(() => vi.advanceTimersByTimeAsync(0));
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
  reply = () => json({ state: "done", tests: [built("a", false), built("b", true)] });
  await act(() => readBuild("p1"));
  expect(said()).toEqual([false, true]);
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
