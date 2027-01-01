/** Browser operations. Query documents and variables are shared with server rendering. */
"use client";

import { readDataUrl } from "./bytes";
import { SITE, type Vote, type Comment } from "./content";
import { ApiError, command, graph, statusOf } from "./graphql/client";
import type {
  EmailInput,
  PasswordInput,
  PlacementInput,
  PostInput,
  ProfileInput,
  ResetInput,
  SignInInput,
  SignUpInput,
} from "./graphql/documents";

export { ApiError, statusOf };

/** What to tell somebody about a failed call. */
export const reason = (e: unknown) => (e instanceof ApiError ? e.message : "something went wrong; try again");

/** Stable keys for optimistic vote state. */
export const postPath = (code: string) => `/posts/${code}`;
export const commentPath = (id: string) => `/comments/${id}`;

type Words = PostInput;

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
/** `approvals`: problems waiting for an operator; none for anybody else. */
export type Unread = { alerts: number; messages: number; approvals: number };
/** A problem, or with `newer` a version of one, that an operator has still to look over. */
export type Waiting = { code: string; title: string; author: string; edition: number; newer: boolean; date: string };
export type Message = { id: string; mine: boolean; body: string; date: string };
export type Chat = { peer: Who; last: Message; unread: number };
export type ChatPage = { peer: Who; items: Message[]; more: boolean };

/** Whether a handle can be had; `reason` says why not. */
export type HandleCheck = { handle: string; available: boolean; reason: string | null };

/** What a link that was mailed is for, and whose account it is about. */
export type MailLink = { kind: "confirm" | "reset"; handle: string; email: string };

async function avatarData(file: File) {
  const url = await readDataUrl(file).catch(() => {
    throw new ApiError(0, "could not read that image");
  });
  return url.split(",")[1];
}

export const api = {
  me: () => graph("me", {}),
  signIn: (input: SignInInput) => graph("signIn", { input }),
  signUp: (input: SignUpInput) => graph("signUp", { input }),
  signOut: () => command("signOut", {}),
  handle: (handle: string) => graph("handleCheck", { handle }),
  changePassword: (input: PasswordInput) => command("changePassword", { input }),
  changeEmail: (input: EmailInput) => graph("changeEmail", { input }),
  sendConfirmation: () => command("sendConfirmation", {}),
  mailLink: (token: string) => graph("mailLink", { token }),
  confirmEmail: (token: string) => command("confirmEmail", { token }),
  askReset: (who: string) => command("askReset", { who }),
  resetPassword: (input: ResetInput) => graph("resetPassword", { input }),
  saveProfile: (input: ProfileInput) => graph("saveProfile", { input }),
  setAvatar: async (file: File) => graph("setAvatar", { data: await avatarData(file) }),
  dropAvatar: () => graph("dropAvatar", {}),

  ban: (handle: string, erase: boolean) => graph("banUser", { handle, erase }),
  liftBan: (handle: string) => graph("liftBan", { handle }),

  post: (code: string, preview?: boolean) => graph("post", { code, preview }),
  publish: (input: Words) => graph("publishPost", { input }),
  savePost: (code: string, input: Words) => graph("editPost", { code, input }),
  deletePost: (code: string) => command("deletePost", { code }),
  draft: () => graph("draft", {}),
  saveDraft: (input: Words, keepalive = false) => graph("saveDraft", { input }, { keepalive }),
  dropDraft: () => command("dropDraft", {}),
  approveProblem: (code: string, approved: boolean, edition: number) => graph("approveProblem", { code, approved, edition }),
  placePost: (code: string, input: PlacementInput) => graph("placePost", { code, input }),
  homeIndex: (page: number) => graph("homeIndex", { page, per: SITE.home.perPage }),
  homePage: (page: number) => graph("posts", { featured: true, page, per: SITE.home.perPage, preview: true }),

  commentDetail: (id: string) => graph("commentDetail", { id }),
  thread: async (code: string, parent?: string, after?: string): Promise<Comment[] & { next?: string | null; total?: number }> => {
    const page = await graph("commentPage", { code, parent, after, per: 20 });
    return Object.assign(page.items.map(c => ({ ...c, replies: [] })), { next: page.next, total: page.total });
  },
  comment: (code: string, body: string, parent?: string) => graph("addComment", { code, body, parent }),
  saveComment: (id: string, body: string) => graph("editComment", { id, body }),
  deleteComment: (id: string) => command("deleteComment", { id }),
  users: (q: string, limit?: number) => graph("users", { q, limit }),
  alerts: (before?: string) => graph("alerts", { before }),
  unread: () => graph("unread", {}),
  readAlerts: (upTo: string) => command("readAlerts", { upTo }),
  chats: (before?: string) => graph("chats", { before }),
  chat: (handle: string, before?: string) => graph("openChat", { handle, before }),
  send: (handle: string, body: string) => graph("sendMessage", { handle, body }),
  vote: (path: string, value: Vote) =>
    path.startsWith("/posts/")
      ? graph("votePost", { code: path.slice("/posts/".length), value })
      : graph("voteComment", { id: path.slice("/comments/".length), value }),
};
