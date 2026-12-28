import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ErrorBox } from "@/components/ui/ErrorBox";

/** each field and what the box says of it, as "Field: words | words" */
const items = () =>
  [...document.querySelectorAll(".errbox__item")].map((li) => {
    const on = li.querySelector(".dim")?.textContent;
    const texts = [...li.querySelectorAll(".errbox__text")].map((t) => t.textContent).join(" | ");
    return on ? `${on}: ${texts}` : texts;
  });

describe("ErrorBox", () => {
  it("says the same words once, keeping the first to say them", () => {
    render(
      <ErrorBox
        problems={[
          { on: "Handle", text: "that handle is taken" },
          { text: "that handle is taken" },
        ]}
      />,
    );
    expect(items()).toEqual(["Handle: that handle is taken"]);
  });

  it("names a field once, with everything wrong with it under the name", () => {
    render(
      <ErrorBox
        problems={[
          { on: "New password", text: "the same as your current password" },
          { on: "Handle", text: "that handle is taken" },
          { on: "New password", text: "too easy to guess." },
        ]}
      />,
    );
    expect(items()).toEqual([
      "New password: the same as your current password | too easy to guess.",
      "Handle: that handle is taken",
    ]);
    expect(screen.getAllByText("New password")).toHaveLength(1);
  });
});
