import { expect, it } from "vitest";
import { brief, briefPage } from "@/lib/brief";
import { pageOf, post } from "../things";

it("keeps the opening words and leaves the rest", () => {
  const whole = post({ body: "# A heading\n\nFirst **words**, @ann.\n\nThen more.", mentions: ["ann"] });
  const cut = brief(whole);
  expect(cut.excerpt).toBe("First words, @ann.");
  expect(cut).not.toHaveProperty("body");
  expect(cut).toMatchObject({ code: whole.code, title: whole.title, up: whole.up, comments: whole.comments });
  // and leaves what it was given alone
  expect(whole.body).toContain("Then more.");
});

it("has nothing to say of an entry with no words", () => expect(brief(post({ body: "" })).excerpt).toBe(""));

it("cuts a page down, but for what is open", () => {
  const [a, b] = [post({ code: "AOJ-B001" }), post({ code: "AOJ-B002" })];
  const page = pageOf([a, b], { pages: 3, total: 41 });
  expect(briefPage(page)).toEqual({ ...page, items: [brief(a), brief(b)] });
  expect(briefPage(page, (p) => p.code === "AOJ-B002").items).toEqual([brief(a), b]);
});
