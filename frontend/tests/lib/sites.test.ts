import { expect, it } from "vitest";
import { outside } from "@/lib/sites";

it.each([
  ["https://codeforces.com/blog/entry/1", null],
  ["https://www.CodeForces.com/", null],
  ["https://en.wikipedia.org/wiki/Trie", null],
  [`${location.origin}/blog`, null],
  ["https://evil.test/codeforces.com", "evil.test"],
  // what stands before an @ is a name to sign in with, not the site
  ["https://github.com@evil.test/", "evil.test"],
  ["https://github.com.evil.test/", "github.com.evil.test"],
  ["https://notwikipedia.org/", "notwikipedia.org"],
  // anybody can have a page under these
  ["https://somebody.github.com/", "somebody.github.com"],
  ["https://github.com:8443/", "github.com:8443"],
  // a letter from another alphabet, as the browser would look it up
  ["https://gıthub.com/", "xn--gthub-n4a.com"],
  ["https://", "https://"],
])("%s leads to %s", (href, site) => expect(outside(href)).toBe(site));
