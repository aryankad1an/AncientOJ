import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import PageLoading from "@/app/(feeds)/loading";

it("shows an accessible page-loading indicator inside the shared site shell", () => {
  render(<PageLoading />);
  const status = within(screen.getByRole("main")).getByRole("status");
  expect(status).toHaveTextContent("Loading page");
  expect(status).toHaveAttribute("aria-live", "polite");
});
