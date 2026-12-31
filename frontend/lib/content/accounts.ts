/** Naming accounts: where one lives and is written to, their own name, and their stand-in picture. */
import type { Profile } from "./model";

export const profileHref = (handle: string) => `/profile/${encodeURIComponent(handle)}`;
export const chatHref = (handle: string) => `/inbox/messages/${encodeURIComponent(handle)}`;

/** Their own name, of which they may have given a part or nothing. */
export const fullName = (p: Pick<Profile, "firstName" | "lastName">) => `${p.firstName} ${p.lastName}`.trim();

/** Two letters for the picture a profile has not uploaded. */
export const initialsOf = (p: Pick<Profile, "firstName" | "lastName" | "username">) =>
  (`${p.firstName[0] ?? ""}${p.lastName[0] ?? ""}` || p.username.slice(0, 2)).toUpperCase();
