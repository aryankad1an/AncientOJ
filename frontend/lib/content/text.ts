/** Cleaning what a writer types into the shape the data keeps. */

/** Tags typed as a comma separated line, cleaned up. */
export const parseTags = (input: string) =>
  Array.from(
    new Set(
      input
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    ),
  );

/** `Sundial School` -> `sundial-school`, so a new org gets the same shaped slug. */
export const slugify = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
