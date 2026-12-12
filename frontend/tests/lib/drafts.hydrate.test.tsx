import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { useDraft } from "@/lib/drafts";

const EMPTY = { title: "" };

function Title({ at }: { at: string }) {
  const { value, patch } = useDraft(at, EMPTY);
  return <input aria-label="Title" value={value.title} onChange={(e) => patch({ title: e.target.value })} />;
}

/**
 * A page loaded straight from the server hydrates: React subscribes to the
 * draft before anything has read it. Development's strict mode subscribes a
 * second time and hid this, so only a production build ever showed it.
 */
it("hears what is typed into a box the server rendered", async () => {
  const at = "test:hydrated";
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(<Title at={at} />);
  render(<Title at={at} />, { container, hydrate: true });
  await userEvent.type(screen.getByLabelText("Title"), "Containers");
  expect(screen.getByLabelText("Title")).toHaveValue("Containers");
});
