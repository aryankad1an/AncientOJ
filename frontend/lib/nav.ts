/** Addresses that come from, or go into, an address. */

/** A path on this site, or the front page: one from a query string is not to be trusted. */
export const safeNext = (next: string | undefined) =>
  next && /^\/(?![/\\])[^\s\\]*$/.test(next) && !/^\/(signin|signup|forgot|reset|confirm)\b/.test(next) ? next : "/";

/** Where to sign in, or up, and come back to `next` after. */
export const signInHref = (next: string) => `/signin?next=${encodeURIComponent(next)}`;
export const signUpHref = (next: string) => `/signup?next=${encodeURIComponent(next)}`;

/** What a page of one member's is handed, `/…/[handle]`: the handle as an address spells it. */
export type HandleParams = { params: Promise<{ handle: string }> };

export const handleOf = async ({ params }: HandleParams) => decodeURIComponent((await params).handle);

/** A query string as Next hands it over, where any key may be repeated. */
export type Query = Record<string, string | string[] | undefined>;

export const queryAll = (q: Query, key: string): string[] => [q[key] ?? []].flat();

export const queryOne = (q: Query, key: string): string => queryAll(q, key)[0] ?? "";

/** `?page=3`, or 1 for anything that is not a page. */
export const queryPage = (q: Query): number => {
  const s = queryOne(q, "page");
  return /^[1-9]\d{0,4}$/.test(s) ? Number(s) : 1;
};
