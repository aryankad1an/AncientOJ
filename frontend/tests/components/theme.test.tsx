import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeToggle } from "@/components/ThemeToggle";
import { THEME_BOOT } from "@/lib/theme";
import { media } from "../things";

it("starts in the system's scheme, and keeps the one chosen for the next visit", async () => {
  media((q) => q.includes("dark"));
  const root = document.documentElement;
  // as the page's first script does, before anything is drawn
  const arrive = () => { root.removeAttribute("data-theme"); new Function(THEME_BOOT)(); };
  arrive();
  expect(root).toHaveAttribute("data-theme", "dark");

  render(<ThemeToggle />);
  const lights = screen.getByRole("switch");
  expect(lights).toBeChecked();
  await userEvent.click(lights);
  expect(lights).not.toBeChecked();
  arrive();
  expect(root).toHaveAttribute("data-theme", "light");
});
