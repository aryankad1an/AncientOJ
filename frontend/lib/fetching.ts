/**
 * Sections whose data a real deployment would fetch stand still for a moment
 * first, so the route's own loading state is the one a reader actually sees.
 *
 * This is a stand-in, not a feature: `data/*.json` is bundled and answers
 * instantly, which would make every loading state flash past unread. Delete
 * `settle` and its callers the day the pages read from the judge instead.
 */
export const FETCH_MS = 300;

export const settle = (ms: number = FETCH_MS) =>
  new Promise<void>((done) => setTimeout(done, ms));
