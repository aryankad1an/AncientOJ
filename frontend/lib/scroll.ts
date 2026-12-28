/** Something between `target` and `end` that can still scroll that way, such as a list open in an editor. */
export function canScrollInside(target: EventTarget | null, end: Element, dy: number) {
  for (let n = target instanceof Element ? target : null; n && n !== end; n = n.parentElement) {
    if (n.scrollHeight <= n.clientHeight || !/(auto|scroll)/.test(getComputedStyle(n).overflowY)) continue;
    if (dy < 0 ? n.scrollTop > 0 : n.scrollTop < n.scrollHeight - n.clientHeight - 1) return true;
  }
  return false;
}
