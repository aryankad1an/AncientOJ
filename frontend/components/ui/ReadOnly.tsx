"use client";

import { createContext, useContext, type ReactNode } from "react";

const Reason = createContext("");

/**
 * Everything in it can be looked at and nothing changed: fields take the caret
 * and the copy but no typing, and what would add, remove, move or run something
 * is greyed out, saying `why`. A field or a control that can only ever be an
 * edit minds this itself; one that is sometimes a view asks `useReadOnly`.
 */
export function ReadOnly({ why, children }: { why: string; children: ReactNode }) {
  return <Reason value={why}>{children}</Reason>;
}

/** Why nothing here can be changed, or nothing where it can. */
export const useReadOnly = () => useContext(Reason);
