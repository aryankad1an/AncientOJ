import { beforeEach, expect, it, vi } from "vitest";
import { visit } from "../navigation";

/** The page as the browser loaded it, by a link or again. */
const loaded = async (type: string, path: string) => {
  vi.resetModules();
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type, name: location.origin + path }] as never);
  return (await import("@/lib/reading")).isPutBack;
};

beforeEach(() => visit("/blog?read=b001"));

it("leaves a reloaded page where the browser puts it, and only the page that was reloaded", async () => {
  const isPutBack = await loaded("reload", "/blog?read=b001");
  expect([isPutBack(), isPutBack()]).toEqual([true, false]);
  expect((await loaded("reload", "/problemset"))()).toBe(false);
  expect((await loaded("navigate", "/blog?read=b001"))()).toBe(false);
});
