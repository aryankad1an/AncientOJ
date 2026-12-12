import type { ReactNode } from "react";
import { InboxBar } from "@/components/Inbox";

/** The bar stays while its halves change beneath it, so its choice animates. */
export default function InboxLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <InboxBar />
      {children}
    </>
  );
}
