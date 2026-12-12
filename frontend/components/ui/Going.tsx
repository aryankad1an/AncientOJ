"use client";

import { useLinkStatus } from "next/link";

/** Inside a link: a rule that beats while the page it leads to is on its way. Nothing, if it comes at once. */
export function Going() {
  return <span className="going" data-on={useLinkStatus().pending || undefined} aria-hidden />;
}
