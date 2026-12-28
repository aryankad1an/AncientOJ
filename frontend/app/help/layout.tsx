import type { ReactNode } from "react";
import { HelpPages } from "@/components/help/HelpPages";

/** The bar stays while the topics change beneath it, so its choice animates. */
export default function HelpLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <HelpPages />
      {children}
    </>
  );
}
