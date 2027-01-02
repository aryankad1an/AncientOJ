import { act, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { CodeEditor, ReadOnly } from "@/components/ui";
import { languageById } from "@/lib/content";
import { caret, fill, put, textIn, type } from "../typing";

const source = () => screen.getByLabelText("Solution source");

const editor = (value = "int main() {}\n", drafted = false) => {
  const { container } = render(
    <CodeEditor value={value} onChange={() => {}} language={languageById("cpp20")} drafted={drafted} />,
  );
  return container.querySelector<HTMLElement>(".ed__scroll")!;
};

const sized = (el: HTMLElement, scrollHeight: number, clientHeight: number, scrollTop = 0) => {
  Object.defineProperty(el, "scrollHeight", { value: scrollHeight, configurable: true });
  Object.defineProperty(el, "clientHeight", { value: clientHeight, configurable: true });
  el.scrollTop = scrollTop;
};

describe("the wheel over the code", () => {
  it("stays with the code when it has nowhere to go, and moves it when it has", () => {
    const el = editor();
    // short code: nothing to scroll, and the page must not take the wheel
    expect(fireEvent.wheel(el, { deltaY: 100 })).toBe(false);

    sized(el, 900, 300);
    expect(fireEvent.wheel(el, { deltaY: 100 })).toBe(true);
    // already at the top, upward goes nowhere
    expect(fireEvent.wheel(el, { deltaY: -100 })).toBe(false);
    // a sideways flick is the CSS's to decide
    expect(fireEvent.wheel(el, { deltaX: 100, deltaY: 10 })).toBe(true);
  });

  it("goes to the page the code stands in, until the code is clicked into and has more to show", () => {
    const { container } = render(
      <CodeEditor inPage value="a" onChange={() => {}} language={languageById("cpp20")} />,
    );
    const el = container.querySelector<HTMLElement>(".ed__scroll")!;
    sized(el, 900, 300);
    expect(fireEvent.wheel(el, { deltaY: -100 })).toBe(true);
    act(() => source().focus());
    expect(fireEvent.wheel(el, { deltaY: -100 })).toBe(false);
    sized(el, 300, 300);
    expect(fireEvent.wheel(el, { deltaY: 100 })).toBe(true);
  });
});

describe("the caret's line", () => {
  it("follows the caret while the button is still down, not from the release", () => {
    const { container } = render(
      <CodeEditor value={"a\nb\nc"} onChange={() => {}} language={languageById("cpp20")} />,
    );
    // the page's selection moves first; no key or click is ever heard of
    put(source(), [2, 0]);
    expect(container.querySelector(".ed__foot")).toHaveTextContent("ln 3 · col 1");
    expect(container.querySelector(".ed__gut [data-on]")).toHaveTextContent("3");
  });
});

describe("a typed character", () => {
  it("is taken at its key, and every other key is left to the browser", () => {
    editor("b");
    put(source(), [0, 0]);
    // true where the browser would go on to do it itself
    const press = (key: string, held = {}) => fireEvent.keyPress(source(), { key, charCode: key.charCodeAt(0), ...held });
    expect(press("a")).toBe(false);
    expect(textIn(source())).toBe("ab");
    expect(press("Enter")).toBe(true);
    expect(press("c", { metaKey: true })).toBe(true);
    expect(textIn(source())).toBe("ab");
  });
});

describe("the editor's line keys", () => {
  function Live() {
    const [v, setV] = useState("a\nb\nc");
    return <CodeEditor value={v} onChange={setV} language={languageById("cpp20")} />;
  }

  it("moves a line with Alt+Down, and copies the whole line with nothing selected", () => {
    render(<Live />);
    put(source(), [0, 0]);
    fireEvent.keyDown(source(), { key: "ArrowDown", altKey: true });
    expect(textIn(source())).toBe("b\na\nc");

    const data = new Map<string, string>();
    const copy = createEvent.copy(source());
    Object.assign(copy, { clipboardData: { setData: (k: string, v: string) => data.set(k, v) } });
    fireEvent(source(), copy);
    expect(data.get("text/plain")).toBe("a\n");
    expect(copy.defaultPrevented).toBe(true);
  });

  it("closes brackets, types over what it closed, and gives a block's body a line of its own", () => {
    render(<Live />);
    fill(source(), "f");
    type(source(), "(x)");
    expect(textIn(source())).toBe("f(x)");
    type(source(), "{");
    fireEvent.keyDown(source(), { key: "Enter" });
    expect(textIn(source())).toBe("f(x){\n    \n}");
    expect(caret(source())).toEqual([1, 4]);
    fill(source(), "");
    type(source(), "[");
    fireEvent.keyDown(source(), { key: "Backspace" });
    expect(textIn(source())).toBe("");
  });
});

describe("editor suggestions", () => {
  function BufferEditor({ lang = "cpp20" }: { lang?: string }) {
    const [v, setV] = useState("");
    return <CodeEditor value={v} onChange={setV} language={languageById(lang)} />;
  }

  function written(value: string) {
    fill(source(), value);
    return source();
  }

  it("completes a member with the caret inside its argument list", () => {
    render(<BufferEditor lang="java17" />);
    const el = written("System.out.println");
    fireEvent.keyDown(el, { key: "Tab" });
    expect(textIn(el)).toBe("System.out.println()");
    expect(caret(el)).toEqual([0, "System.out.println(".length]);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("uses the receiver declaration even when a nearer comment names a different type", () => {
    render(<BufferEditor />);
    const el = written("std::stack<int> nums;\n// vector<int> nums;\nnums.pu");
    fireEvent.keyDown(el, { key: "Tab" });
    expect(textIn(el)).toBe("std::stack<int> nums;\n// vector<int> nums;\nnums.push()");
  });

  it("keeps multiline strings opaque to both bracket matching and suggestions across blocks", () => {
    const { container } = render(<BufferEditor lang="python3" />);
    const el = written('"""' + "\n".repeat(35) + "(pri");
    fireEvent.keyDown(el, { key: " ", ctrlKey: true });
    expect(screen.queryByRole("listbox")).toBeNull();
    put(el, [35, 1]);
    expect(container.querySelector(".ed__d")).toBeNull();
    expect(container.querySelector(".ed__ln:last-child .t-s:last-child")).toHaveTextContent("(pri");
  });

  it("replaces the entire identifier without duplicating existing call parentheses", () => {
    render(<BufferEditor lang="python3" />);
    const el = written("printable()");
    put(el, [0, 4]);
    fireEvent.keyDown(el, { key: " ", ctrlKey: true });
    fireEvent.keyDown(el, { key: "Enter" });
    expect(textIn(el)).toBe("print()");
    expect(caret(el)).toEqual([0, 6]);
  });

  it("skips strings and comments and only suggests real identifiers", () => {
    const { container } = render(<BufferEditor />);
    sized(container.querySelector(".ed__scroll")!, 400, 400);
    written('string s = "pri');
    expect(screen.queryByRole("listbox")).toBeNull();
    written("/* pri");
    expect(screen.queryByRole("listbox")).toBeNull();
    const el = written('int privateCount; // privateOther\n"privateText";\npriv');
    expect(screen.getByRole("option", { selected: true })).toHaveTextContent("privateCount");
    expect(screen.getByRole("listbox")).not.toHaveTextContent(/privateOther|privateText/);
    fireEvent.keyDown(el, { key: "ArrowLeft" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("leaves Enter free after a complete local name that prefixes another name", () => {
    render(<BufferEditor lang="python3" />);
    const el = written("score = 0\nscoreTotal = 0\nscore");
    fireEvent.keyDown(el, { key: "Enter" });
    expect(textIn(el)).toBe("score = 0\nscoreTotal = 0\nscore\n");
  });

  it("inserts multiline snippets at the current indentation and selects the first edit point", () => {
    render(<BufferEditor />);
    const el = written("    fori");
    fireEvent.keyDown(el, { key: "Tab" });
    expect(textIn(el)).toBe("    for (int i = 0; i < ; i++) {\n        \n    }");
    expect(caret(el)).toEqual([0, textIn(el).indexOf("; i++")]);
  });

  it("moves through Rust member suggestions and dismisses them without changing source", () => {
    const { container } = render(<BufferEditor lang="rust" />);
    sized(container.querySelector(".ed__scroll")!, 400, 400);
    const el = written("Vec::");
    const first = screen.getByRole("option", { selected: true });
    fireEvent.keyDown(el, { key: "ArrowDown" });
    expect(screen.getByRole("option", { selected: true })).not.toBe(first);
    fireEvent.keyDown(el, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(textIn(el)).toBe("Vec::");
  });
});

describe("a key that does nothing in the code", () => {
  const said = () => document.querySelector(".sf > [aria-live]")!.textContent;
  const press = (key: string, more = {}) => fireEvent.keyDown(source(), { key, ...more });

  it.each([
    ["Tab", { shiftKey: true }, "no indent to take off"],
    ["ArrowUp", { altKey: true }, "already the first line"],
    ["ArrowDown", { altKey: true }, "already the last line"],
    ["s", { ctrlKey: true }, "saved as you type"],
    ["Enter", { ctrlKey: true }, "nothing to run here"],
  ])("says why, for %s with %j", (key, more, why) => {
    editor("a", true);
    act(() => source().focus());
    press(key, more);
    expect(said()).toBe(why);
  });

  it("leaves Ctrl+S to a page that saves by itself, and still keeps it from the browser", () => {
    editor("a");
    act(() => source().focus());
    expect(press("s", { ctrlKey: true })).toBe(false);
    expect(said()).toBe("");
  });

  it("says why nothing can be typed in code that is only to be read", () => {
    render(
      <ReadOnly why="read only: not yours">
        <CodeEditor value="a" onChange={() => {}} language={languageById("cpp20")} />
      </ReadOnly>,
    );
    act(() => source().focus());
    press("Enter");
    expect([textIn(source()), said()]).toEqual(["a", "read only: not yours"]);
  });
});

describe("find and replace", () => {
  function Code() {
    const [value, setValue] = useState("int cat = 1;\nint Cat = cat;\nconcat(cat);");
    return <CodeEditor value={value} onChange={setValue} language={languageById("cpp20")} />;
  }
  const find = () => screen.getByRole("textbox", { name: "Find" });
  const tally = () => document.querySelector(".find__tally")!.textContent;

  it("goes round what it finds, from the caret on, by the case and the words asked for", () => {
    render(<Code />);
    put(source(), [1, 0]);
    fireEvent.keyDown(source(), { key: "f", ctrlKey: true });
    fireEvent.change(find(), { target: { value: "cat" } });
    // the first after the caret, not the first there is
    expect(tally()).toBe("2 / 5");
    fireEvent.click(screen.getByRole("button", { name: "Aa" }));
    fireEvent.click(screen.getByRole("button", { name: "ab" }));
    expect(tally()).toBe("2 / 3");
    fireEvent.keyDown(find(), { key: "Enter" });
    expect(tally()).toBe("3 / 3");
    fireEvent.keyDown(find(), { key: "Enter" });
    expect(tally()).toBe("1 / 3");
    fireEvent.keyDown(find(), { key: "Enter", shiftKey: true });
    expect(tally()).toBe("3 / 3");
    // and it is selected in the code
    expect([caret(source()), String(getSelection())]).toEqual([[2, 10], "cat"]);

    fireEvent.click(screen.getByRole("button", { name: ".*" }));
    fireEvent.change(find(), { target: { value: "(" } });
    expect(tally()).toBe("bad pattern");
    expect(screen.getByRole("button", { name: "next" })).toBeDisabled();
    fireEvent.keyDown(find(), { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Find" })).toBeNull();
    expect(source()).toHaveFocus();
  });

  it("replaces one, then all the rest as one step to undo", () => {
    render(<Code />);
    put(source(), [0, 0]);
    fireEvent.keyDown(source(), { key: "f", ctrlKey: true });
    fireEvent.change(find(), { target: { value: "cat" } });
    fireEvent.click(screen.getByRole("button", { name: "Show replace" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Replace with" }), { target: { value: "dog" } });
    fireEvent.click(screen.getByRole("button", { name: "replace" }));
    const once = "int dog = 1;\nint Cat = cat;\nconcat(cat);";
    expect(textIn(source())).toBe(once);
    expect(tally()).toBe("1 / 4");
    fireEvent.click(screen.getByRole("button", { name: "all" }));
    expect(textIn(source())).toBe("int dog = 1;\nint dog = dog;\ncondog(dog);");
    fireEvent.keyDown(source(), { key: "z", ctrlKey: true });
    expect(textIn(source())).toBe(once);
  });
});
