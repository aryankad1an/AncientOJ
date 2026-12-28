"use client";

import { Component, createRef, type ReactNode } from "react";

/** Where each named part stood, and a copy of a pane that is about to go. */
type Before = { parts: Map<string, DOMRect>; pane: HTMLElement | null; down: number[]; at: DOMRect };

/** A duration as CSS has it, in ms: the build writes `320ms` as `.32s`. */
const msOf = (css: string) => parseFloat(css) * (/\dms\s*$/.test(css) ? 1 : 1000) || 320;

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Carries a `SplitPane` inside it from closed to open and back in one motion.
 *
 * Growing the pane instead squeezed what stands beside it on every frame, so
 * its lines broke anew all the way and its columns jumped into one half way.
 * Here everything takes its last place and width at once, and only then moves:
 * the pane slides over the edge as it is, a part named by `data-glide` slides
 * with it where it stays on its line, and comes up in its new place where it
 * does not. A class, as only one is told of a change before it is drawn.
 */
export class Glide extends Component<{ open: boolean; children: ReactNode }> {
  private box = createRef<HTMLDivElement>();
  private under: Animation[] = [];

  private parts = () => [...this.box.current!.querySelectorAll<HTMLElement>("[data-glide]")];

  /** The pane, while it stands beside the rest and not under it. */
  private pane() {
    const pane = this.box.current!.querySelector<HTMLElement>(".sp__side");
    return pane && pane.getBoundingClientRect().left > this.box.current!.getBoundingClientRect().left + 1 ? pane : null;
  }

  getSnapshotBeforeUpdate(was: { open: boolean }): Before | null {
    const box = this.box.current;
    if (!box?.animate || was.open === this.props.open || still()) return null;
    const pane = was.open ? this.pane() : null;
    const copy = pane && (pane.cloneNode(true) as HTMLElement);
    if (pane && copy) {
      const at = pane.getBoundingClientRect();
      const from = box.getBoundingClientRect();
      copy.className = "glide__gone";
      copy.toggleAttribute("inert", true);
      copy.setAttribute("aria-hidden", "true");
      copy.style.cssText = `left:${at.left - from.left}px;top:${at.top - from.top}px;width:${at.width}px;height:${at.height}px`;
    }
    return {
      parts: new Map(this.parts().map((el) => [el.dataset.glide!, el.getBoundingClientRect()])),
      pane: copy,
      // a copy starts at its top, however far down the original was read
      down: pane ? [...pane.querySelectorAll("*")].map((el) => el.scrollTop) : [],
      at: box.getBoundingClientRect(),
    };
  }

  componentDidUpdate(_: unknown, __: unknown, before: Before | null) {
    if (!before) return;
    const box = this.box.current!;
    this.stop();
    const css = getComputedStyle(box);
    const duration = msOf(css.getPropertyValue("--t-3"));
    const easing = css.getPropertyValue("--ease").trim() || "ease-out";
    const move = (el: HTMLElement, from: Keyframe, to: Keyframe = {}) => {
      const made = el.animate([from, to], { duration, easing });
      this.under.push(made);
      return made;
    };

    const now = box.getBoundingClientRect();
    for (const el of this.parts()) {
      const was = before.parts.get(el.dataset.glide!);
      const is = el.getBoundingClientRect();
      const down = was ? is.top - now.top - (was.top - before.at.top) : 1;
      const across = was ? was.left - before.at.left - (is.left - now.left) : 0;
      if (Math.abs(down) >= 1) move(el, { opacity: 0, transform: "translateY(12px)" });
      else if (Math.abs(across) >= 1) move(el, { transform: `translateX(${across}px)` });
    }

    const pane = this.props.open && this.pane();
    if (pane) {
      const from = { transform: `translateX(${pane.offsetWidth}px)` };
      move(pane, from);
      const bar = box.querySelector<HTMLElement>(".sp__bar");
      if (bar) move(bar, from);
    }
    const gone = before.pane;
    if (gone) {
      box.append(gone);
      gone.querySelectorAll("*").forEach((el, i) => before.down[i] && (el.scrollTop = before.down[i]));
      const out = move(gone, {}, { transform: "translateX(100%)" });
      out.onfinish = out.oncancel = () => gone.remove();
    }
  }

  componentWillUnmount() {
    this.stop();
  }

  private stop() {
    this.under.forEach((a) => a.cancel());
    this.under = [];
    // an event of its own tells of a cancelled one, a frame too late
    this.box.current?.querySelectorAll(".glide__gone").forEach((el) => el.remove());
  }

  render() {
    return <div ref={this.box} className="glide">{this.props.children}</div>;
  }
}
