/** The organisation directory, and the lookups by slug, name and invite code. */
import orgsJson from "@/data/orgs.json";
import type { Org, OrgAccess, OrgKind } from "./model";
import { PROBLEMS } from "./problems";

type OrgFile = {
  kinds: readonly OrgKind[];
  access: readonly OrgAccess[];
  items: Org[];
};

const orgFile = orgsJson as OrgFile;

export const ORGANISATIONS = orgFile.items;
export const ORG_KINDS = orgFile.kinds;
export const ORG_ACCESS = orgFile.access;

export const orgHref = (slug: string) => `/orgs/${slug}`;

export const findOrg = (slug: string) =>
  ORGANISATIONS.find((o) => o.slug === slug) ?? null;

/** Problems published under an organisation, by its slug. */
export const problemsInOrg = (slug: string) => PROBLEMS.filter((p) => p.org === slug);

/** The display name behind an org slug. The only place `orgs.json` is read for a name. */
export const orgName = (slug: string) => findOrg(slug)?.name ?? slug;

/** `slug -> name` for menus that show organisations by name but filter by slug. */
export const ORG_NAMES: Record<string, string> = Object.fromEntries(
  ORGANISATIONS.map((o) => [o.slug, o.name]),
);

/** A code identifies one organisation, case and spacing ignored. */
export const orgByCode = (code: string) => {
  const wanted = code.trim().replace(/\s+/g, "").toUpperCase();
  if (wanted === "") return null;
  return ORGANISATIONS.find((o) => o.code.toUpperCase() === wanted) ?? null;
};
