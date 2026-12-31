/** For what is read once in the browser and never changes after: there is nobody to tell. */
export const never = () => () => {};

/** Those to be told when something changes: `on` adds one, and answers what takes it off again. */
export function listeners<T = void>() {
  const all = new Set<(what: T) => void>();
  return {
    on: (fn: (what: T) => void) => {
      all.add(fn);
      return () => void all.delete(fn);
    },
    tell: (what: T) => all.forEach((fn) => fn(what)),
  };
}
