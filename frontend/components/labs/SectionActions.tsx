"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * The open section's controls belong to the project bar, beside the project's
 * own, rather than to a second bar under it. The section still renders them —
 * it is the only thing that knows what they do — and they land up there.
 */
const Slot = createContext<HTMLElement | null>(null);

export const SectionSlot = Slot.Provider;

export function SectionActions({ children }: { children: ReactNode }) {
  const slot = useContext(Slot);
  return slot ? createPortal(children, slot) : null;
}
