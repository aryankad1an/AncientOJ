/**
 * As a `ref`, gives the focus to what has just appeared. The page stays where it
 * is: a browser would scroll it to bring what has the focus into view, and a
 * menu opened near the foot of the page would have the whole of it lurch.
 */
export const takeFocus = (el: HTMLElement | null) => el?.focus({ preventScroll: true });
