import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { StatusView } from "@/components/StatusView";
import { cached } from "../things";

it("says which part is down, and that the rest is not known when the API does not answer", () => {
  const { unmount } = render(<StatusView first={{ judge: false, labs: true }} />, { wrapper: cached() });
  expect(screen.getByRole("status")).toHaveTextContent(/Siterunning.*Judgedown: submissions are kept.*Labsrunning/);
  unmount();
  render(<StatusView first={null} />, { wrapper: cached() });
  expect(screen.getByRole("status")).toHaveTextContent(/Sitedown.*Judgenot known.*Labsnot known/);
});
