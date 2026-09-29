/**
 * How long a section whose data a real deployment would fetch stands still
 * first (see `Fetching`), so its loading state is seen rather than flashed.
 *
 * This is a stand-in, not a feature: `data/*.json` is bundled and answers
 * instantly. Delete it and `Fetching` the day the pages read from the judge.
 */
export const FETCH_MS = 300;
