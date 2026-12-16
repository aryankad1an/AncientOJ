import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ProjectRow } from "@/components/labs/ProjectList";
import type { Summary } from "@/lib/projects/api";

const summary = (published: Summary["published"]): Summary => ({
  id: "p1",
  name: "Sum of two",
  kind: "problem",
  created: "2026-12-01T10:00:00Z",
  updated: "2026-12-02T10:00:00Z",
  title: "Sum of Two",
  owner: "ann",
  role: "owner",
  done: 8,
  of: 8,
  published,
});

const row = (published: Summary["published"]) =>
  render(<ProjectRow project={summary(published)} n={1} onOpen={() => {}} onDuplicate={() => {}} onRemove={() => {}} />);

it("a withdrawn project names its code, says it is out of the problemset, and may be removed", () => {
  row({ code: "AOJ-P003", approved: true, withdrawn: true });
  expect(screen.getByRole("link", { name: "AOJ-P003" })).toHaveAttribute("href", "/problemset/AOJ-P003");
  expect(screen.getByText(/out of the problemset/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "remove" })).toBeEnabled();
});

it("a project in the problemset is unpublished before it is removed", () => {
  row({ code: "AOJ-P003", approved: false, withdrawn: false });
  expect(screen.getByText(/published, not reviewed yet/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "remove" })).toBeDisabled();
});
