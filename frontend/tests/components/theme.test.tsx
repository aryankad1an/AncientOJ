import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { THEME_BOOT, ThemeProvider } from "@/components/ThemeProvider";
import { ThemeToggle } from "@/components/ThemeToggle";

it("starts in the system's scheme, and keeps the one chosen for the next visit", async () => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("dark") }));
  const root = document.documentElement;
  // as the page's first script does, before anything is drawn
  const arrive = () => { root.removeAttribute("data-theme"); new Function(THEME_BOOT)(); };
  arrive();
  expect(root).toHaveAttribute("data-theme", "dark");

  render(<ThemeProvider><ThemeToggle /></ThemeProvider>);
  const lights = screen.getByRole("switch");
  expect(lights).toBeChecked();
  await userEvent.click(lights);
  expect(lights).not.toBeChecked();
  arrive();
  expect(root).toHaveAttribute("data-theme", "light");
});
