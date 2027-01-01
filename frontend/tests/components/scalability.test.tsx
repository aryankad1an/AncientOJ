import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Pagination } from "@/components/ui/Pagination";

it("keeps the number of pagination controls bounded even for 100,000 pages", async () => {
  const change = vi.fn();
  render(<Pagination page={50000} pages={100000} onPage={change} keepPosition={false} />);
  const pager = within(screen.getByRole("navigation", { name: "Pagination" }));
  expect(pager.getAllByRole("button")).toHaveLength(9);
  expect(pager.getByRole("button", { name: "50000" })).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(pager.getByRole("button", { name: "100000" }));
  expect(change).toHaveBeenCalledWith(100000);
});

it("keeps the page numbers and gaps together in a single strip", () => {
  render(<Pagination page={24} pages={50} onPage={vi.fn()} />);
  const strip = document.querySelector(".pager__numbers")!;
  expect([...strip.children].map(el => el.textContent)).toEqual(["1", "…", "22", "23", "24", "25", "26", "…", "50"]);
  expect(within(strip as HTMLElement).getByRole("button", { name: "24" })).toHaveAttribute("aria-pressed", "true");
  expect(strip.querySelectorAll('.pager__gap[aria-hidden="true"]')).toHaveLength(2);
});
