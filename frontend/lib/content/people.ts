/** Who exists: the register of people, the account, and a profile for anyone in it. */
import peopleJson from "@/data/people.json";
import profileJson from "@/data/profile.json";
import type { Person, Profile } from "./model";
import { problemByCode } from "./problems";

/** The one register of who exists. Every `author` field is a handle in here. */
export const PEOPLE = (peopleJson as { items: Person[] }).items;

export const personByHandle = (handle: string) =>
  PEOPLE.find((p) => p.handle === handle) ?? null;

export const profileHref = (handle: string) => `/profile/${encodeURIComponent(handle)}`;

/**
 * Anyone's profile, in the account's own shape so one page renders both. The
 * account answers from `profile.json`; everyone else is assembled from the
 * register. Null for a handle nobody holds, so the route can 404.
 */
export function profileOf(handle: string): Profile | null {
  if (handle === PROFILE.username) return PROFILE;
  const p = personByHandle(handle);
  if (!p) return null;
  const [firstName, ...rest] = p.name.split(" ");
  return {
    username: p.handle,
    firstName,
    lastName: rest.join(" "),
    joined: p.joined,
    lastVisit: p.lastVisit ?? p.joined,
    avatar: null,
    bio: p.blurb,
    orgs: p.orgs ?? [],
    recent: p.recent ?? [],
  };
}

/** Two letters for the picture a profile has not uploaded. */
export const initialsOf = (p: Pick<Profile, "firstName" | "lastName" | "username">) =>
  (`${p.firstName[0] ?? ""}${p.lastName[0] ?? ""}` || p.username.slice(0, 2)).toUpperCase();

export const PROFILE = profileJson as Profile;

/** A submission as the profile shows it. The title is resolved, not stored. */
export const submissions = (profile: Profile) =>
  profile.recent.map((r) => ({ ...r, title: problemByCode(r.code)?.title ?? r.code }));
