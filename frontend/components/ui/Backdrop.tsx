"use client";

import { useEffect, useRef } from "react";
import { labyrinth } from "@/lib/backdrop/labyrinth";
import { slabs } from "@/lib/backdrop/slabs";
import { stage } from "@/lib/backdrop/stage";

const SCENES = { slabs, labyrinth };

/**
 * A moving relief under a part of the page. It goes first in the element it
 * lies behind, and stays flat under whatever there is marked `data-clear`, so
 * that words set straight on it can be read. Decoration, so it is kept from a
 * screen reader; and for somebody who asked for no motion it is one picture.
 */
export function Backdrop({ scene }: { scene: keyof typeof SCENES }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => stage(host.current!, SCENES[scene]), [scene]);
  return <div ref={host} className="backdrop" aria-hidden />;
}
