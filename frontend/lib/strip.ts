/**
 * A strip of links or buttons that scrolls sideways on a narrow screen can hold
 * the chosen one past its edge. This centres it by moving the strip alone:
 * `scrollIntoView` would scroll the page too, whenever the strip is off screen.
 */
export function revealChosen(strip: HTMLElement | null, chosen: string) {
  const item = strip?.querySelector<HTMLElement>(chosen);
  if (!strip || !item || strip.scrollWidth <= strip.clientWidth) return;
  const left = item.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft;
  const right = left + item.offsetWidth;
  if (left < strip.scrollLeft || right > strip.scrollLeft + strip.clientWidth) {
    strip.scrollLeft = left - (strip.clientWidth - item.offsetWidth) / 2;
  }
}
