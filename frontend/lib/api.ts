/** Every call the browser makes to the API. */
"use client";

import { SITE, type Comment, type FullProblem, type Post, type PostPage, type Profile, type Tally, type Vote } from "./content";
import { homePath } from "./nav";

export class ApiError extends Error {
  /** `status` is 0 when nothing answered */
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** What to tell somebody about a failed call. */
export const reason = (e: unknown) =>
  e instanceof ApiError ? e.message : "something went wrong; try again";

export async function call<T>(
  method: string,
  path: string,
  body?: unknown,
  /** finish even if the page is closed: a last save on the way out */
  keepalive = false,
): Promise<T> {
  const raw = body instanceof Blob;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      ...(keepalive && { keepalive }),
      ...(body !== undefined && { body: raw ? body : JSON.stringify(body) }),
      headers:
        body === undefined || raw ? undefined : { "content-type": "application/json" },
    });
  } catch {
    throw new ApiError(0, "could not reach the server; try again");
  }
  if (res.status === 204) return undefined as T;
  // an error page from in front of the API is not JSON
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const said = (data as { detail?: unknown } | null)?.detail;
    throw new ApiError(
      res.status,
      typeof said === "string" ? said : "could not reach the server; try again",
    );
  }
  return data as T;
}

/** An entry or a comment, as the address its votes go to. */
export const postPath = (code: string) => `/posts/${code}`;
export const commentPath = (id: string) => `/comments/${id}`;

type Words = { title: string; body: string };

/** The entry being written, as the account keeps it; `saved` is null when there is none. */
export type Draft = Words & { saved: string | null };

/** Somebody, as a line in a list shows them. */
export type Who = { handle: string; firstName: string; lastName: string; avatar: string | null };

/** Something that happened to you: you were named, your entry answered, or you. */
export type Alert = {
  id: string;
  kind: "mention" | "comment" | "reply";
  actor: Who;
  /** the entry it happened under */
  post: string;
  title: string;
  /** the comment, when it was one */
  comment: string | null;
  excerpt: string;
  date: string;
  read: boolean;
};
export type AlertPage = { items: Alert[]; more: boolean };
export type Unread = { alerts: number; messages: number };
export type Message = { id: string; mine: boolean; body: string; date: string };
export type Chat = { peer: Who; last: Message; unread: number };
export type ChatPage = { peer: Who; items: Message[]; more: boolean };

/** Whether a handle can be had; `reason` says why not. */
export type HandleCheck = { handle: string; available: boolean; reason: string | null };

export const api = {
  me: () => call<Profile | null>("GET", "/auth/me"),
  signIn: (form: { handle: string; password: string }) =>
    call<Profile>("POST", "/auth/login", form),
  signUp: (form: {
    handle: string;
    firstName: string;
    lastName: string;
    password: string;
  }) => call<Profile>("POST", "/auth/signup", form),
  signOut: () => call<void>("POST", "/auth/logout"),
  handle: (handle: string) =>
    call<HandleCheck>("GET", `/auth/handles?handle=${encodeURIComponent(handle)}`),
  /** signs out everywhere else; this browser stays signed in */
  changePassword: (form: { current: string; new: string }) =>
    call<void>("PUT", "/auth/password", form),

  saveProfile: (form: Pick<Profile, "username" | "firstName" | "lastName" | "bio">) =>
    call<Profile>("PATCH", "/profile", form),
  setAvatar: (file: File) => call<Profile>("PUT", "/profile/avatar", file),
  dropAvatar: () => call<Profile>("DELETE", "/profile/avatar"),

  post: (code: string) => call<Post>("GET", postPath(code)),
  publish: (words: Words) => call<Post>("POST", "/posts", words),
  savePost: (code: string, words: Words) => call<Post>("PATCH", postPath(code), words),
  deletePost: (code: string) => call<void>("DELETE", postPath(code)),
  draft: () => call<Draft>("GET", "/posts/draft"),
  /** an empty one is dropped; `keepalive` for the save made as the page closes */
  saveDraft: (words: Words, keepalive = false) =>
    call<Draft>("PUT", "/posts/draft", words, keepalive),
  dropDraft: () => call<void>("DELETE", "/posts/draft"),
  /** an operator's: on the home page or not, pinned or not; pinning puts it there */
  /** An operator's word on a problem published from Labs. */
  approveProblem: (code: string, approved: boolean) =>
    call<FullProblem>("PUT", `/problems/${encodeURIComponent(code)}/approval`, { approved }),
  placePost: (code: string, place: { home: boolean; pinned: boolean }) =>
    call<Post>("PUT", `${postPath(code)}/placement`, place),
  homePage: (page: number) => call<PostPage>("GET", homePath(page, SITE.home.perPage)),

  thread: (code: string) => call<Comment[]>("GET", `${postPath(code)}/comments`),
  comment: (code: string, body: string, parent?: string) =>
    call<Comment>("POST", `${postPath(code)}/comments`, { body, parent }),
  saveComment: (id: string, body: string) => call<Comment>("PATCH", commentPath(id), { body }),
  deleteComment: (id: string) => call<void>("DELETE", commentPath(id)),

  /** who a half-typed mention could be */
  users: (prefix: string) => call<Who[]>("GET", `/users?q=${encodeURIComponent(prefix)}`),

  alerts: (before?: string) => call<AlertPage>("GET", `/inbox${before ? `?before=${before}` : ""}`),
  unread: () => call<Unread>("GET", "/inbox/unread"),
  /** everything up to this alert is read; anything newer is not */
  readAlerts: (upTo: string) => call<void>("POST", "/inbox/read", { upTo }),
  chats: () => call<Chat[]>("GET", "/messages"),
  /** opening a conversation reads it */
  chat: (handle: string, before?: string) =>
    call<ChatPage>(
      "GET",
      `/messages/${encodeURIComponent(handle)}${before ? `?before=${before}` : ""}`,
    ),
  send: (handle: string, body: string) =>
    call<Message>("POST", `/messages/${encodeURIComponent(handle)}`, { body }),

  /** `path` is a `postPath` or a `commentPath` */
  vote: (path: string, value: Vote) => call<Tally>("PUT", `${path}/vote`, { value }),
};
