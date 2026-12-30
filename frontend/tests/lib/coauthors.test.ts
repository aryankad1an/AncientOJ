/** Two people at one project: a page of the site, and a co-author who saves under it. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { graphFetch } from "../graph";
import { profile, reader } from "../things";
import { ApiError } from "@/lib/api";
import { test as newTest } from "@/lib/labs";
import { blankProject } from "@/lib/projects/model";
import { labs, type Edits, type Stored } from "@/lib/projects/api";
import { resetBuilds, startBuild, useBuild } from "@/lib/projects/build";
import { projectDraftKey, renameDrafts } from "@/lib/projects/drafts";
import { publish } from "@/lib/projects/publish";
import {
  KEEP_AFTER, LOOK_EVERY, attachFile, choose, discard, duplicateProject, flush, loadProject, onNewer, patchProject, resetProjects,
  savedProject, useProject, useProjects, useSaving,
} from "@/lib/projects/store";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const [a, b, c] = ["a", "b", "c"].map((id) => newTest({ id, input: id }));

/** What Labs has, and every call it got. A save on an older revision than its own is refused, as it is there. */
let at: Stored;
let sent: { operation: string; revision?: number; patch?: Edits }[];
const operations = () => sent.map((s) => s.operation);
/** the co-author's save */
const bob = (patch: Partial<Stored>) => void (at = { ...at, ...patch, revision: at.revision + 1, savedBy: "bob" });
const save = (revision: number, patch: Edits) => {
  if (revision !== at.revision) return json({ detail: "somebody else saved the project since you opened it" }, 409);
  const { meta, ...rest } = patch;
  at = { ...at, ...rest, ...(meta && { meta: { ...at.meta, ...JSON.parse(JSON.stringify(meta)) } }), revision: revision + 1, savedBy: "ann" };
  return json({ revision: at.revision, updated: at.updated });
};
let answer: (operation: string) => Response | Promise<Response> | undefined;

beforeEach(async () => {
  reader(profile());
  resetProjects("ann");
  resetBuilds();
  localStorage.clear();
  vi.useFakeTimers();
  at = { ...blankProject("Histogram"), id: "p", title: "", owner: "ann", role: "owner", done: 0, of: 7, published: null, revision: 1,
    savedBy: "ann", tests: [a, b, c] };
  sent = [];
  answer = () => undefined;
  vi.stubGlobal("fetch", graphFetch(async ({ operationName, variables }) => {
    const patch = "patch" in variables ? { revision: variables.revision, patch: variables.patch as Edits } : {};
    sent.push({ operation: operationName, ...patch });
    const said = await answer(operationName);
    if (said) return said;
    if (operationName === "project") return json(at);
    if (operationName === "projectStanding") return json({ revision: at.revision, built: null, published: at.published });
    if (operationName === "patchProject") return save(patch.revision!, patch.patch!);
    throw new Error(operationName);
  }));
  await loadProject("p");
  sent = [];
});
afterEach(() => {
  resetProjects();
  resetBuilds();
  vi.useRealTimers();
});

const project = () => renderHook(() => useProject("p")).result;
const saving = () => renderHook(() => useSaving("p")).result;
const pause = () => act(() => vi.advanceTimersByTimeAsync(KEEP_AFTER));
/** The page is closed, and opened again. */
const reopen = async () => {
  resetProjects("ann");
  await loadProject("p");
};
const say = (statement: string) => act(() => patchProject("p", { doc: { ...savedProject("p")!.doc, statement } }));

it("sends nothing until it is saved, and brings the edits back after the page is closed", async () => {
  const page = project();
  sent = [];
  say("mine");
  await pause();
  // typed as the page goes, before the pause is over
  act(() => patchProject("p", { name: "Renamed" }));
  act(() => void window.dispatchEvent(new Event("pagehide")));
  expect(operations()).toEqual([]);

  await act(reopen);
  expect(page.current.project).toMatchObject({ name: "Renamed", doc: { statement: "mine" } });
  await act(() => flush("p"));
  expect(sent.at(-1)!.patch).toMatchObject({ name: "Renamed", doc: { statement: "mine" } });
  expect(localStorage).toHaveLength(0);
});

it("saves on top of what a co-author saved, without asking, where they changed something else", async () => {
  const told = vi.fn();
  const off = onNewer(told);
  say("mine");
  bob({ doc: { ...at.doc, input: "theirs" }, tests: [a, { ...b, input: "theirs" }, c] });
  await act(() => flush("p"));
  off();
  expect(sent.filter((s) => s.patch).map((s) => s.revision)).toEqual([1, 2]);
  expect(at).toMatchObject({ revision: 3, doc: { statement: "mine", input: "theirs" }, tests: [{}, { input: "theirs" }, {}] });
  expect(project().current.project).toMatchObject({ doc: { statement: "mine", input: "theirs" } });
  expect(told).toHaveBeenCalledExactlyOnceWith({ id: "p", by: "bob", mine: true, clash: false });
});

it("sends nothing over a co-author's change to the same part before the setter picks, and loses neither", async () => {
  const [page, state] = [project(), saving()];
  say("mine");
  act(() => patchProject("p", { tests: [a, c] }));
  bob({ doc: { ...at.doc, statement: "theirs" }, tests: [a, { ...b, input: "theirs" }, c] });
  await act(() => expect(flush("p")).rejects.toThrow("Pick whose statement, T2 to keep first."));
  // pressed again, or opened again, it is still to be picked
  await act(() => expect(flush("p")).rejects.toThrow("Pick whose"));
  await act(reopen);
  await act(() => expect(flush("p")).rejects.toThrow("Pick whose"));
  expect(at).toMatchObject({ revision: 2, doc: { statement: "theirs" } });
  const [statement, test] = state.current.clashes;

  act(() => choose("p", statement, "theirs"));
  expect(page.current.project!.doc.statement).toBe("theirs");
  act(() => patchProject("p", { doc: { ...page.current.project!.doc, statement: "theirs, and more" } }));
  act(() => choose("p", statement, "mine"));
  expect(page.current.project!.doc.statement).toBe("mine");
  act(() => choose("p", statement, "theirs"));
  expect(page.current.project!.doc.statement).toBe("theirs, and more");
  act(() => choose("p", test, "theirs"));
  expect(page.current.project!.tests.map((t) => t.input)).toEqual(["a", "theirs", "c"]);

  await act(() => flush("p"));
  expect(at).toMatchObject({ revision: 3, doc: { statement: "theirs, and more" }, tests: [{}, { input: "theirs" }, {}] });
  expect(state.current).toMatchObject({ save: "saved", clashes: [] });
});

it("takes the co-author's version whole without a save of its own", async () => {
  say("mine");
  bob({ doc: { ...at.doc, statement: "theirs" } });
  await act(() => expect(flush("p")).rejects.toThrow("Pick whose"));
  const state = saving();
  act(() => choose("p", state.current.clashes[0], "theirs"));
  sent = [];
  await act(() => flush("p"));
  expect(operations()).toEqual([]);
  expect(state.current).toMatchObject({ save: "saved", clashes: [] });
});

it("carries edits from an earlier visit over to what has been saved since", async () => {
  const mine = newTest({ id: "m", input: "mine" });
  act(() => patchProject("p", { tests: [{ ...a, input: "mine" }, b, c, mine] }));
  await pause();
  // a test that was not touched is not kept, only named
  expect(localStorage.getItem(projectDraftKey("p"))).not.toContain(JSON.stringify(c).slice(0, 40));
  bob({ tests: [a, { ...c, input: "theirs" }] });
  await act(reopen);
  expect(project().current.project!.tests.map((t) => t.input)).toEqual(["mine", "theirs", "mine"]);
  expect(saving().current).toMatchObject({ save: "unsaved", clashes: [] });
});

it("finds a co-author's save while it is open, and keeps what is typed on top of it", async () => {
  const page = project();
  await act(() => vi.advanceTimersByTimeAsync(0));
  bob({ name: "Theirs" });
  await act(() => vi.advanceTimersByTimeAsync(LOOK_EVERY));
  expect(page.current.project!.name).toBe("Theirs");
  say("mine");
  bob({ name: "Theirs again" });
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(page.current.project).toMatchObject({ name: "Theirs again", doc: { statement: "mine" } });
  // nobody saved since: it asks, and reads nothing
  sent = [];
  await act(() => vi.advanceTimersByTimeAsync(LOOK_EVERY));
  expect(operations()).toEqual(["projectStanding"]);
});

it("names the co-authors in a save only to change them, as a handle on the page may be nobody's by now", async () => {
  at = { ...at, meta: { ...at.meta, coauthors: ["bob"] } };
  await act(reopen);
  act(() => patchProject("p", { meta: { ...at.meta, title: "T" } }));
  await act(() => flush("p"));
  expect(sent.at(-1)!.patch!.meta).toMatchObject({ title: "T" });
  expect(sent.at(-1)!.patch!.meta).not.toHaveProperty("coauthors");
  act(() => patchProject("p", { meta: { ...savedProject("p")!.meta, coauthors: ["bob", "cat"] } }));
  await act(() => flush("p"));
  expect(sent.at(-1)!.patch!.meta!.coauthors).toEqual(["bob", "cat"]);
});

it("has nothing to save once an edit is undone, or discarded", async () => {
  const state = saving();
  say("mine");
  expect(state.current.save).toBe("unsaved");
  say("");
  await pause();
  expect(state.current.save).toBe("saved");
  say("mine");
  act(() => patchProject("p", { name: "Renamed" }));
  await pause();
  act(() => discard("p"));
  expect(project().current.project).toMatchObject({ name: "Histogram", doc: { statement: "" } });
  expect([state.current.save, localStorage.length]).toEqual(["saved", 0]);
});

it("still has to save what is undone or typed while a save is on its way", async () => {
  let arrived!: () => void;
  answer = (operation) => operation === "patchProject" ? new Promise((r) => (arrived = () => r(save(at.revision, sent.at(-1)!.patch!)))) : undefined;
  say("mine");
  const first = flush("p");
  await act(() => vi.advanceTimersByTimeAsync(0));
  say("");
  await pause();
  arrived();
  await act(() => first);
  answer = () => undefined;
  expect([at.doc.statement, saving().current.save]).toEqual(["mine", "unsaved"]);
  await act(() => flush("p"));
  expect(at.doc.statement).toBe("");
});

it("keeps the edits of a save that failed, and says so to somebody who no longer writes the project", async () => {
  const state = saving();
  say("mine");
  await pause();
  answer = (operation) => operation === "patchProject" ? json({ detail: "the project is over 8 MB" }, 413) : undefined;
  await act(() => expect(flush("p")).rejects.toThrow("over 8 MB"));
  expect(state.current.save).toEqual({ failed: "the project is over 8 MB" });
  answer = () => json({ detail: "no project with that id" }, 404);
  await act(() => expect(flush("p")).rejects.toThrow("you no longer write it"));
  expect(project().current.project!.doc.statement).toBe("mine");
  expect(localStorage.getItem(projectDraftKey("p"))).toContain("mine");
});

it("is the same in two tabs: what one types, saves or discards", async () => {
  const [page, state] = [project(), saving()];
  await act(() => vi.advanceTimersByTimeAsync(0));
  const key = projectDraftKey("p");
  const other = (draft: object | null) => act(async () => {
    if (draft) localStorage.setItem(key, JSON.stringify(draft));
    else localStorage.removeItem(key);
    window.dispatchEvent(new StorageEvent("storage", { key }));
    await vi.advanceTimersByTimeAsync(0);
  });
  const typed = (name: string, revision = 1) => ({ revision, base: { name: "Histogram" }, patch: { name }, clashes: [] });
  await other(typed("Typed there"));
  expect([page.current.project!.name, state.current.save]).toEqual(["Typed there", "unsaved"]);
  // saved there, and gone on with
  save(1, { name: "Typed there" });
  await other({ ...typed("And more", 2), base: { name: "Typed there" } });
  expect([page.current.project!.name, savedProject("p")!.name]).toEqual(["And more", "Typed there"]);
  await other(null);
  expect([page.current.project!.name, state.current.save]).toEqual(["Typed there", "saved"]);
});

it("asks before the page is left with more than the browser can keep", async () => {
  project();
  const leave = () => {
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  };
  say("small");
  expect(leave()).toBe(false);
  const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("full");
  });
  say("large");
  expect(leave()).toBe(true);
  expect(saving().current.kept).toBe(false);
  // the smaller one it had would come back as the latest
  expect(localStorage.getItem(projectDraftKey("p"))).toBeNull();
  full.mockRestore();
});

it("keeps edits for the account that made them, by whatever handle", async () => {
  say("ann's");
  reader(profile({ username: "bob" }));
  await act(() => loadProject("p"));
  expect(project().current.project!.doc.statement).toBe("");
  renameDrafts("ann", "anna");
  reader(profile({ username: "anna" }));
  await act(() => loadProject("p"));
  expect(project().current.project!.doc.statement).toBe("ann's");
});

it("moves with its own picture, and reads what came with it where somebody saved in between", async () => {
  const picture = { name: "a.png", type: "image/png", w: 1, h: 1, data: "data:,x" };
  answer = (operation) => {
    if (operation !== "uploadProjectFile") return undefined;
    const file = { id: `f${at.revision}`, name: "a.png", type: "image/png", bytes: 1, w: 1, h: 1, added: "", url: "" };
    at = { ...at, files: [...at.files, file], revision: at.revision + 1 };
    return json({ ...file, revision: at.revision });
  };
  say("mine");
  await act(() => attachFile("p", picture));
  await act(reopen);
  sent = [];
  await act(() => flush("p"));
  expect(sent).toMatchObject([{ operation: "patchProject", revision: 2 }]);

  bob({ name: "Theirs" });
  await act(() => attachFile("p", picture));
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(project().current.project).toMatchObject({ name: "Theirs", files: [{}, {}], doc: { statement: "mine" } });
});

it("does not publish what a co-author saved meanwhile before the owner has seen it", async () => {
  answer = (operation) => operation === "projectBuild" ? json({ state: "done", tests: at.tests.map((t) => ({ id: t.id, stale: false })) }) : undefined;
  bob({ doc: { ...at.doc, statement: "theirs" } });
  await act(() => expect(publish("p")).rejects.toThrow("Look it over"));
  expect(operations()).not.toContain("publishProject");
  expect(project().current.project!.doc.statement).toBe("theirs");
});

it("runs the tests as they are saved now, and still knows which were changed on the page since", async () => {
  vi.spyOn(labs, "build").mockResolvedValue({ state: "running", step: "", done: 0, of: 3, message: null, tests: [] });
  vi.spyOn(labs, "progress").mockResolvedValue({ state: "done", step: "", done: 3, of: 3, message: null });
  vi.spyOn(labs, "readBuild").mockImplementation(async () => ({
    state: "done", step: "", done: 3, of: 3, message: null, tests: at.tests.map((t) => ({ id: t.id, stale: false }) as never),
  }));
  bob({ tests: [a, { ...b, input: "theirs" }, c] });
  const build = renderHook(() => useBuild("p"));
  await act(() => startBuild("p"));
  expect(project().current.project!.tests[1].input).toBe("theirs");
  act(() => patchProject("p", { tests: at.tests.map((t) => (t.id === "a" ? { ...t, input: "changed" } : t)) }));
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(Object.values(build.result.current.tests).map((t) => t.stale)).toEqual([true, false, false]);
});

it("says why the tests cannot be run, and follows a co-author's run of them", async () => {
  const build = renderHook(() => useBuild("p"));
  vi.spyOn(labs, "build").mockRejectedValue(new ApiError(409, "Delete a project to make room"));
  const read = vi.spyOn(labs, "readBuild").mockResolvedValue({ state: "idle", step: "", done: 0, of: 0, message: null, tests: [] });
  await act(() => startBuild("p"));
  expect(build.result.current).toMatchObject({ running: false, error: "Delete a project to make room" });
  read.mockResolvedValue({ state: "running", step: "judge", done: 1, of: 3, message: null, tests: [] });
  await act(() => startBuild("p"));
  expect(build.result.current).toMatchObject({ running: true, error: "" });
});

it("marks a project with edits only this browser has, and copies it with them", async () => {
  vi.spyOn(labs, "list").mockResolvedValue([at, { ...at, id: "q" }]);
  const copy = vi.spyOn(labs, "duplicate").mockResolvedValue({ ...at, id: "copy" });
  say("mine");
  resetProjects("ann");
  const shelf = renderHook(() => useProjects());
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(shelf.result.current.items.map((p) => p.unsaved)).toEqual([true, false]);
  await act(() => duplicateProject("p"));
  expect(copy).toHaveBeenCalledOnce();
  expect(at.doc.statement).toBe("mine");
  expect(shelf.result.current.items.find((p) => p.id === "p")!.unsaved).toBe(false);
});
