import { createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CodeEditor } from "@/components/ui";
import { languageById } from "@/lib/content";

beforeEach(() =>
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  ),
);

const editor = (value = "int main() {}\n") => {
  const { container } = render(
    <CodeEditor value={value} onChange={() => {}} language={languageById("cpp20")} />,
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
    container.querySelector("textarea")!.focus();
    expect(fireEvent.wheel(el, { deltaY: -100 })).toBe(false);
    sized(el, 300, 300);
    expect(fireEvent.wheel(el, { deltaY: 100 })).toBe(true);
  });
});

describe("the caret's line", () => {
  it("follows the caret while the button is still down, not from the release", async () => {
    const { container } = render(
      <CodeEditor value={"a\nb\nc"} onChange={() => {}} language={languageById("cpp20")} />,
    );
    const ta = screen.getByLabelText<HTMLTextAreaElement>("Solution source");
    ta.focus();
    // a press moves the caret as its default action; React hears nothing of it until mouseup
    fireEvent.pointerDown(ta);
    fireEvent.mouseDown(ta);
    ta.setSelectionRange(4, 4);
    await waitFor(() => expect(container.querySelector(".ed__foot")).toHaveTextContent("ln 3 · col 1"));
    expect(container.querySelector(".ed__gut [data-on]")).toHaveTextContent("3");
  });
});

describe("the editor's line keys", () => {
  function Live() {
    const [v, setV] = useState("a\nb\nc");
    return <CodeEditor value={v} onChange={setV} language={languageById("cpp20")} />;
  }

  it("moves a line with Alt+Down, and copies the whole line with nothing selected", () => {
    render(<Live />);
    const ta = screen.getByLabelText<HTMLTextAreaElement>("Solution source");
    ta.focus();
    ta.setSelectionRange(0, 0);
    fireEvent.keyDown(ta, { key: "ArrowDown", altKey: true });
    expect(ta.value).toBe("b\na\nc");

    const data = new Map<string, string>();
    const copy = createEvent.copy(ta);
    Object.assign(copy, { clipboardData: { setData: (k: string, v: string) => data.set(k, v) } });
    fireEvent(ta, copy);
    expect(data.get("text/plain")).toBe("a\n");
    expect(copy.defaultPrevented).toBe(true);
  });
});

describe("editor suggestions", () => {
  function BufferEditor({ lang = "cpp20" }: { lang?: string }) {
    const [v, setV] = useState("");
    return <CodeEditor value={v} onChange={setV} language={languageById(lang)} />;
  }

  function source(value: string) {
    const el = screen.getByLabelText<HTMLTextAreaElement>("Solution source");
    fireEvent.change(el, { target: { value } });
    return el;
  }

  it("completes a member with the caret inside its argument list", () => {
    render(<BufferEditor lang="java17" />);
    const el = source("System.out.println");
    fireEvent.keyDown(el, { key: "Tab" });
    expect(el.value).toBe("System.out.println()");
    expect(el.selectionStart).toBe(el.value.length - 1);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("uses the receiver declaration even when a nearer comment names a different type", () => {
    render(<BufferEditor />);
    const el = source("std::stack<int> nums;\n// vector<int> nums;\nnums.pu");
    fireEvent.keyDown(el, { key: "Tab" });
    expect(el.value).toBe("std::stack<int> nums;\n// vector<int> nums;\nnums.push()");
  });

  it("keeps multiline strings opaque to both bracket matching and suggestions across blocks", () => {
    const { container } = render(<BufferEditor lang="python3" />);
    const el = source('"""' + "\n".repeat(35) + "(pri");
    fireEvent.keyDown(el, { key: " ", ctrlKey: true });
    expect(screen.queryByRole("listbox")).toBeNull();
    el.setSelectionRange(el.value.length - 3, el.value.length - 3);
    fireEvent.select(el);
    expect(container.querySelector(".ed__d")).toBeNull();
    expect(container.querySelector(".ed__hl code:last-child .t-s:last-child")).toHaveTextContent("(pri");
  });

  it("replaces the entire identifier without duplicating existing call parentheses", () => {
    render(<BufferEditor lang="python3" />);
    const el = source("printable()");
    el.setSelectionRange(4, 4);
    fireEvent.keyDown(el, { key: " ", ctrlKey: true });
    fireEvent.keyDown(el, { key: "Enter" });
    expect(el.value).toBe("print()");
    expect(el.selectionStart).toBe(6);
  });

  it("skips strings and comments and only suggests real identifiers", () => {
    const { container } = render(<BufferEditor />);
    sized(container.querySelector(".ed__scroll")!, 400, 400);
    source('string s = "pri');
    expect(screen.queryByRole("listbox")).toBeNull();
    source("/* pri");
    expect(screen.queryByRole("listbox")).toBeNull();
    const el = source('int privateCount; // privateOther\n"privateText";\npriv');
    expect(screen.getByRole("option", { selected: true })).toHaveTextContent("privateCount");
    expect(screen.getByRole("listbox")).not.toHaveTextContent(/privateOther|privateText/);
    fireEvent.keyDown(el, { key: "ArrowLeft" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("leaves Enter free after a complete local name that prefixes another name", () => {
    render(<BufferEditor lang="python3" />);
    const el = source("score = 0\nscoreTotal = 0\nscore");
    fireEvent.keyDown(el, { key: "Enter" });
    expect(el.value).toBe("score = 0\nscoreTotal = 0\nscore\n");
  });

  it("inserts multiline snippets at the current indentation and selects the first edit point", () => {
    render(<BufferEditor />);
    const el = source("    fori");
    fireEvent.keyDown(el, { key: "Tab" });
    expect(el.value).toBe("    for (int i = 0; i < ; i++) {\n        \n    }");
    expect(el.selectionStart).toBe(el.value.indexOf("; i++"));
  });

  it("moves through Rust member suggestions and dismisses them without changing source", () => {
    render(<BufferEditor lang="rust" />);
    const el = source("Vec::");
    const first = screen.getByRole("option", { selected: true });
    fireEvent.keyDown(el, { key: "ArrowDown" });
    expect(screen.getByRole("option", { selected: true })).not.toBe(first);
    fireEvent.keyDown(el, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(el.value).toBe("Vec::");
  });
});
