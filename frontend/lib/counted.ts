/** A number and what it counts: "1 word", "2 words". `many` is for a word that takes more than an s. */
export const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
