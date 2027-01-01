import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { Footer } from "@/components/Footer";

it("renders the footer links without a scroll gesture", () => {
  render(<Footer />);
  const footer = within(screen.getByRole("contentinfo"));
  expect(footer.getByRole("link", { name: "Status" })).toHaveAttribute("href", "/status");
  expect(footer.getByRole("link", { name: "GitHub" })).toHaveAttribute("href", "https://github.com/aryankad1an/AncientOJ");
});
