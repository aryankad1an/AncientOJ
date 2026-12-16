/** Cleaning what a writer types into the shape the data keeps. */

/** `Sundial School` -> `sundial-school`, so a new org gets the same shaped slug. */
export const slugify = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
