"use client";

import { usePathname } from "next/navigation";
import { Segmented, SubBar } from "../ui";
import { TipsSwitch } from "./TipsSwitch";
import { HELP, helpHref, helpTopic } from "@/lib/help";

/**
 * The help pages, joined: each is a page of its own. The bar lives in their
 * layout, as the inbox's does, so it stays put between them and its fill slides across.
 */
export function HelpPages() {
  const topic = usePathname().split("/")[2] ?? "";
  if (!helpTopic(topic)) return null;
  return (
    <SubBar>
      <nav className="bar" aria-label="Help pages">
        <Segmented options={HELP.map((t) => t.id)} value={topic} href={helpHref} label={(id) => helpTopic(id)?.short ?? id} />
        <span className="bar__end">
          <TipsSwitch />
        </span>
      </nav>
    </SubBar>
  );
}
