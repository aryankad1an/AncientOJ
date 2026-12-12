/** Naming accounts: where one lives, and its stand-in picture. */
import type { Profile } from "./model";

export const profileHref = (handle: string) => `/profile/${encodeURIComponent(handle)}`;

/** Two letters for the picture a profile has not uploaded. */
export const initialsOf = (p: Pick<Profile, "firstName" | "lastName" | "username">) =>
  (`${p.firstName[0] ?? ""}${p.lastName[0] ?? ""}` || p.username.slice(0, 2)).toUpperCase();
