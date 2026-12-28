import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NewProject } from "@/components/labs/NewProject";
import { FilesTab } from "@/components/labs/tabs/FilesTab";
import { FormatTab } from "@/components/labs/tabs/FormatTab";
import { labs, resetProjects, useProject, type Project, type Stored } from "@/lib/projects";
import { blankProject } from "@/lib/projects/model";
import { ApiError } from "@/lib/api";
import { visit } from "../navigation";
import { slide } from "../things";

const stored = (over: Partial<Stored> = {}): Stored => ({
  ...blankProject("Histogram"), id: "h", owner: "ann", role: "owner", title: "", done: 0, of: 7, published: null, revision: 1, ...over,
});

/** A section of the project as the store has it, so that what is changed is what is shown next. */
async function open(Tab: (props: { project: Project }) => React.ReactNode, over: Partial<Stored> = {}) {
  vi.spyOn(labs, "read").mockResolvedValue(stored(over));
  function Open() {
    const { project } = useProject("h");
    return project && <Tab project={project} />;
  }
  render(<Open />);
  await waitFor(() => expect(labs.read).toHaveBeenCalled());
  await act(async () => {});
}

beforeEach(() => {
  visit("/labs?project=h");
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(resetProjects);

it("shows the file an input format makes, as its lines are written, moved and taken out", async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(labs, "patch").mockResolvedValue({ revision: 2, updated: "" });
  await open(FormatTab);
  const file = () => [...document.querySelectorAll(".shape__t")].map((l) => l.textContent);
  const holds = async (line: number, kind: RegExp) => {
    await user.click(within(document.querySelectorAll<HTMLElement>(".dfn__row")[line]).getAllByRole("button")[0]);
    await user.click(await screen.findByRole("option", { name: kind }));
  };

  expect(file()).toEqual(["n"]);
  await user.click(screen.getByRole("button", { name: /add another line/ }));
  await holds(1, /^array/i);
  await user.clear(screen.getByRole("textbox", { name: "length" }));
  await user.type(screen.getByRole("textbox", { name: "length" }), "n");
  await user.clear(screen.getByRole("textbox", { name: "elements called" }));
  await user.type(screen.getByRole("textbox", { name: "elements called" }), "a[[i]");
  expect(file()).toEqual(["n", "a[1] a[2] … a[n]"]);

  // the length is read after the line that needs it
  await user.click(screen.getByRole("button", { name: "move line 2 up" }));
  expect(file()).toEqual(["a[1] a[2] … a[n]", "n"]);
  expect(document.querySelector(".cwk__main")).toHaveTextContent("n is not read before this line");

  await user.click(screen.getAllByRole("button", { name: "remove" })[0]);
  await slide("remove");
  expect(file()).toEqual(["n"]);
  await waitFor(() => expect(save).toHaveBeenCalled(), { timeout: 3000 });
  expect(save.mock.lastCall![2]).toMatchObject({ format: [{ kind: "ints", names: "n" }] });
});

const picture = { id: "f", name: "tree.svg", type: "image/svg+xml", bytes: 2000, w: 4, h: 3, added: "today", url: "/tree" };

it("keeps the pictures dropped on it, up to the first it cannot, and takes one out", async () => {
  const user = userEvent.setup();
  vi.stubGlobal("Image", class {
    naturalWidth = 4;
    naturalHeight = 3;
    onload = () => {};
    set src(_: string) { queueMicrotask(() => this.onload()); }
    decode = async () => {};
  });
  const upload = vi.spyOn(labs, "upload").mockImplementation(async (_, file) => ({ ...picture, id: "g", name: file.name, revision: 2 }));
  const drop = vi.spyOn(labs, "dropFile").mockResolvedValue(3);
  await open(FilesTab, { files: [picture], doc: { ...blankProject("").doc, statement: "![](tree.svg)" } });

  fireEvent.drop(document.querySelector(".fls")!, { dataTransfer: { files: [
    new File(["<svg/>"], "tree.svg", { type: "image/svg+xml" }),
    new File(["x"], "notes.pdf", { type: "application/pdf" }),
    new File(["<svg/>"], "late.svg", { type: "image/svg+xml" }),
  ] } });
  expect(await screen.findByText(/^notes\.pdf is application\/pdf/)).toBeVisible();
  // under a name of its own, as the statement places pictures by name
  expect(upload).toHaveBeenCalledOnce();
  expect(upload.mock.calls[0][1].name).toBe("tree-2.svg");
  const rows = () => screen.getAllByRole("listitem").map((row) => row.textContent);
  expect(rows()).toEqual([
    expect.stringMatching(/^tree\.svg.*placed in the statement/),
    expect.stringMatching(/^tree-2\.svg.*not placed yet/),
  ]);

  await user.click(within(screen.getAllByRole("listitem")[0]).getByRole("button", { name: /remove|delete/ }));
  expect(screen.getByText(/^tree\.svg is used in the statement/)).toBeVisible();
  await slide("remove");
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(drop).toHaveBeenCalledExactlyOnceWith("h", "f");
});

it("starts a project under the name given, and keeps the name when it is refused", async () => {
  const user = userEvent.setup();
  const made = vi.fn();
  const create = vi.spyOn(labs, "create").mockRejectedValueOnce(new ApiError(429, "that is enough projects")).mockResolvedValue(stored());
  render(<NewProject onCreated={made} />);
  await user.click(screen.getByRole("button", { name: "new project" }));
  const name = screen.getByRole("textbox", { name: /Project name/ });
  await user.type(name, "   {Enter}");
  expect(create).not.toHaveBeenCalled();

  await user.type(name, "Trees {Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent("that is enough projects");
  expect(made).not.toHaveBeenCalled();
  await user.type(name, "{Enter}");
  await waitFor(() => expect(made).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "h" })));
  expect(create.mock.calls.map((c) => c[0])).toEqual(["Trees", "Trees"]);
});
