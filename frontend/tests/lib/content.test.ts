import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ARTICLES,
  CATEGORIES,
  ORGANISATIONS,
  PROBLEMS,
  SITE,
  ago,
  entryHref,
  entryNo,
  entrySlug,
  fmt,
  initialsOf,
  profileHref,
  today,
} from "@/lib/content";

describe("dates", () => {
  it.each([
    ["2026-09-02", "02 Sep 2026"],
    ["2026-01-01T00:00:00Z", "01 Jan 2026"],
    ["2026-12-31T23:59:59Z", "31 Dec 2026"],
    // always the one day, wherever it is read
    ["2026-12-31T23:30:00-05:00", "01 Jan 2027"],
  ])("%s is %s", (iso, said) => expect(fmt(iso)).toBe(said));

  const now = new Date("2026-03-15T12:00:00Z");
  it.each([
    ["2026-03-15T12:00:00Z", "just now"],
    ["2026-03-15T11:59:01Z", "just now"],
    // a clock a little ahead of the reader's
    ["2026-03-15T12:00:30Z", "just now"],
    ["2026-03-15T11:59:00Z", "a minute ago"],
    ["2026-03-15T11:30:00Z", "30 minutes ago"],
    ["2026-03-15T11:00:01Z", "59 minutes ago"],
    ["2026-03-15T11:00:00Z", "an hour ago"],
    ["2026-03-14T12:00:01Z", "23 hours ago"],
    ["2026-03-14T12:00:00Z", "yesterday"],
    ["2026-03-13T23:59:00Z", "2 days ago"],
    ["2026-02-14T12:00:00Z", "29 days ago"],
    ["2026-02-13T12:00:00Z", "13 Feb 2026"],
    ["2026-03-15", "today"],
    ["2026-03-16", "today"],
    ["2026-03-14", "yesterday"],
  ])("%s reads %s", (iso, said) => expect(ago(iso, now)).toBe(said));

  it("stores today as a day", () => expect(today()).toMatch(/^\d{4}-\d\d-\d\d$/));
});

it("names an entry", () => {
  expect(entryNo("AOJ-B029")).toBe("B029");
  expect(entrySlug("AOJ-B029")).toBe("b029");
  expect(entryHref("AOJ-B1234")).toBe("/blog?read=b1234");
});

describe("people", () => {
  it("draws initials for anybody", () => {
    const of = (firstName: string, lastName: string, username = "handle") =>
      initialsOf({ firstName, lastName, username });
    expect([of("ann", "lee"), of("Ann", ""), of("", "")]).toEqual(["AL", "A", "HA"]);
  });

  it("links to a profile", () => expect(profileHref("a.b-c")).toBe("/profile/a.b-c"));
});

it("shows something on the home page", () => expect(SITE.home.perPage).toBeGreaterThan(0));

it("carries no sample content of its own", () => {
  // it is the API's to give; what is here only says how the site works
  expect(readdirSync("data").sort()).toEqual(["help.json", "judge.json", "labs.json", "site.json"]);
  expect([PROBLEMS, ORGANISATIONS, ARTICLES, CATEGORIES]).toEqual([[], [], [], []]);
});
