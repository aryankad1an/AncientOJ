/** Shared by the content modules, and kept out of the index: it is how they count, not what they say. */

/** Counts for the note beside a name in a menu, as strings the menu can show. */
export const countBy = <T,>(items: T[], key: (item: T) => string): Record<string, string> =>
  items.reduce<Record<string, string>>((acc, item) => {
    const k = key(item);
    acc[k] = String(Number(acc[k] ?? 0) + 1);
    return acc;
  }, {});
