// TBD in other phases: Orgs. No page uses this yet; it is kept for when the section is built.
/** The organisation directory, and the lookups by slug and name. */
import type { Org, OrgAccess, OrgKind } from "./model";
import { PROBLEMS } from "./problems";

/** None, until organisations are built and the API has them. */
export const ORGANISATIONS: Org[] = [];

export const ORG_KINDS: readonly OrgKind[] = ["university", "club", "company", "community"];
export const ORG_ACCESS: readonly OrgAccess[] = ["open", "request", "invite"];

export const orgHref = (slug: string) => `/orgs/${slug}`;

export const findOrg = (slug: string) =>
  ORGANISATIONS.find((o) => o.slug === slug) ?? null;

/** Problems published under an organisation, by its slug. */
export const problemsInOrg = (slug: string) => PROBLEMS.filter((p) => p.org === slug);

/** The display name behind an org slug. */
export const orgName = (slug: string) => findOrg(slug)?.name ?? slug;

/** `slug -> name` for menus that show organisations by name but filter by slug. */
export const ORG_NAMES: Record<string, string> = Object.fromEntries(
  ORGANISATIONS.map((o) => [o.slug, o.name]),
);
