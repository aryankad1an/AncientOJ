"use client";

import { useEffect, useRef } from "react";
import { maze } from "@/lib/backdrop/maze";
import { monoliths } from "@/lib/backdrop/monoliths";
import { slabs } from "@/lib/backdrop/slabs";
import { stacks } from "@/lib/backdrop/stacks";
import { stage } from "@/lib/backdrop/stage";

const SCENES = { slabs, monoliths, maze, stacks };
export type SceneName = keyof typeof SCENES;

/**
 * A moving drawing under a part of the page. It goes first in the element it
 * lies behind, and keeps clear of whatever there is marked `data-clear`, so
 * that words set straight on it can be read. Decoration, so it is kept from a
 * screen reader; and for somebody who asked for no motion it is one picture.
 */
export function Backdrop({ scene }: { scene: SceneName }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => stage(host.current!, SCENES[scene]), [scene]);
  return <div ref={host} className="backdrop" aria-hidden />;
}
