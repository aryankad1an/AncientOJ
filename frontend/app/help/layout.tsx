import type { ReactNode } from "react";
import { HelpPages } from "@/components/help/HelpPages";

/** The top of the page stays while the guides change beneath it, so its choice animates. */
export default function HelpLayout({ children }: { children: ReactNode }) {
  return (
    <main className="shelf hlp">
      <HelpPages />
      {children}
    </main>
  );
}
