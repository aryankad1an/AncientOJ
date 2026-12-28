/** A duration as CSS has it, in ms: the build writes `320ms` as `.32s`. */
export const msOf = (css: string) => parseFloat(css) * (/\dms\s*$/.test(css) ? 1 : 1000) || 320;

/** Has the reader asked for things not to move? */
export const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
