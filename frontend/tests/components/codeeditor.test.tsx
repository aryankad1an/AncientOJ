import { createEvent, fireEvent, render, screen } from "@testing-library/react";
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
