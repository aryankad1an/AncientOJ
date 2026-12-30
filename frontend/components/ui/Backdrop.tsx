"use client";

import { useEffect, useRef } from "react";
import { rules, squares, swell } from "@/lib/backdrop/grids";
import { slabs } from "@/lib/backdrop/slabs";
import { stage } from "@/lib/backdrop/stage";

const SCENES = { slabs, squares, swell, rules };
export type SceneName = keyof typeof SCENES;

/**
 * A drawing under a part of the page. It goes first in the element it lies
 * behind, and what stands up in it keeps clear of whatever there is marked
 * `data-clear`, so that words set straight on it can be read. Decoration, so it
 * is kept from a screen reader; and for somebody who asked for no motion it is
 * one picture.
 */
export function Backdrop({ scene }: { scene: SceneName }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => stage(host.current!, SCENES[scene]), [scene]);
  return <div ref={host} className="backdrop" aria-hidden />;
}
