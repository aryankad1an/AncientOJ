/** The things the tests pass around, and how they stand up a page. */
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, vi } from "vitest";
import type { Comment, Post, PostHead, PostPage, Profile } from "@/lib/content";
import { setMe } from "@/lib/session";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { makeQueryClient } from "@/lib/query";
import { LABS, field, newId, starterOf, test } from "@/lib/labs";
import { ORIGINAL, type Project } from "@/lib/projects/model";

export const profile = (over: Partial<Profile> = {}): Profile => ({
  username: "ann",
  firstName: "Ann",
  lastName: "Lee",
  joined: "2026-01-05T10:00:00Z",
  lastVisit: "2026-02-05T10:00:00Z",
  avatar: null,
  bio: "",
  ...over,
});

export const post = (over: Partial<Post> = {}): Post => ({
  code: "AOJ-B029",
  title: "A title",
  author: "bob",
  date: "2026-01-10T10:00:00Z",
  edited: null,
  featured: false,
  pinned: false,
  body: "First words.",
  mentions: [],
  comments: 0,
  up: 5,
  down: 2,
  vote: 0,
  ...over,
});

/** An entry as a list has it while it is closed. */
export const head = (over: Partial<PostHead> = {}): PostHead => {
  const { body, ...rest } = post();
  return { ...rest, excerpt: body, ...over };
};

export const comment = (over: Partial<Comment> = {}): Comment => ({
  id: "1",
  parent: null,
  author: "bob",
  deleted: false,
  date: "2026-01-11T10:00:00Z",
  edited: null,
  body: "A remark.",
  mentions: [],
  up: 1,
  down: 0,
  vote: 0,
  replies: [],
  ...over,
});

export const pageOf = (items: Post[], over: Partial<PostPage> = {}): PostPage => ({
  items,
  page: 1,
  pages: 1,
  total: items.length,
  authors: [],
  ...over,
});

/** Who the browser thinks is reading: somebody, or nobody. */
export const reader = (who: Profile | null) => act(() => setMe(who));

/** What the window answers to a media query; a test that does not say has a wide one, with a mouse. */
export const media = (answers: (query: string) => boolean) =>
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: answers(q), addEventListener() {}, removeEventListener() {} }));

/** A window as narrow as a phone's. */
export const phone = () => media((q) => !q.includes("min-width"));

/** Lets so much time go by, once a test has stopped the clock. */
export const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

export const button = (name: string | RegExp) => screen.getByRole("button", { name });

/** A promise to be settled by hand, for looking at what happens meanwhile. */
export function later<T>() {
  let answer!: (v: T) => void;
  let refuse!: (e: unknown) => void;
  const promise = new Promise<T>((a, r) => {
    answer = a;
    refuse = r;
  });
  return { promise, answer, refuse };
}

/** The Markdown editor as a plain box: the real one is a page of `contenteditable`. */
export function MarkdownEditor({
  label,
  value,
  onChange,
  placeholder,
  onKeyDown,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  onKeyDown?: React.KeyboardEventHandler;
}) {
  return (
    <textarea
      aria-label={label}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
    />
  );
}

/** A cache of its own, as the site's layout gives a page one: `render(ui, { wrapper: cached() })`. */
export function cached() {
  const client = makeQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  return function Cached({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

/** Answers the question that is open, "slide to …", and waits for the slide to be over. */
export async function slide(to: string) {
  const handle = screen.getByRole("slider", { name: `slide to ${to}` });
  fireEvent.keyDown(handle, { key: "End" });
  await waitFor(() => expect(handle).not.toBeInTheDocument());
  // the handle goes before React runs the effects of what the slide did, and a test may read what those say
  await act(async () => {});
}

/** A project as Labs starts one. */
export function blankProject(name: string): Project {
  return {
    id: newId(),
    name: name.trim() || "Untitled project",
    kind: "problem",
    created: "2026-01-20",
    updated: "2026-01-20",
    meta: {
      title: "",
      origin: ORIGINAL,
      coauthors: [],
      timeMs: LABS.timeMs,
      memoryMb: LABS.memoryMb,
    },
    doc: { statement: "", input: "", output: "", notes: "" },
    files: [],
    format: [field({ kind: "ints", names: "n" })],
    validator: { lang: "cpp20", code: starterOf("validator", "cpp20"), reads: "stdin", on: false },
    solution: { lang: "cpp20", code: starterOf("solution", "cpp20") },
    tests: [test({ sample: true })],
    checker: {
      mode: "builtin",
      builtin: "wcmp",
      eps: "1e-6",
      lang: "cpp20",
      code: starterOf("checker", "cpp20"),
      reads: "answer",
    },
  };
}
