/**
 * For `npm run test:late`: makes React's work come late, as it does on a busy machine, so that a test
 * which looks before that work is done fails each time and not once in a hundred.
 */
if (process.env.LATE) {
  const real = globalThis.setTimeout;
  // React's scheduler takes `setImmediate` as it loads, so this file is loaded before anything of React's
  globalThis.setImmediate = ((work: () => void) =>
    // what is still to come once a file is done has no page left to be done on
    real(() => typeof window !== "undefined" && work(), 15)) as unknown as typeof setImmediate;
}
