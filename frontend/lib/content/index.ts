/**
 * Typed access to `data/*.json`, one module per part of the site. Swap those
 * files for API calls later and nothing that imports `@/lib/content` moves.
 */
export * from "./model";
export * from "./dates";
export * from "./text";
export * from "./site";
export * from "./people";
export * from "./problems";
export * from "./posts";
export * from "./orgs";
export * from "./edu";
