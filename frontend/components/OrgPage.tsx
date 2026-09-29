"use client";

import Link from "next/link";
import { OrgView } from "./OrgView";
import { BarLink, FeedEmpty, SectionBar } from "./ui";
import { useOrgs } from "@/lib/orgs";

/** Resolves a slug against the shipped directory and the orgs filed here. */
export function OrgPage({ slug }: { slug: string }) {
  const org = useOrgs().find((o) => o.slug === slug);

  if (!org) {
    return (
      <>
        <div className="subbar">
          <div className="bar">
            <Link className="mono dim backlink" href="/orgs">
              ← organisations
            </Link>
            <span className="mono dim">{slug}</span>
          </div>
        </div>
        <SectionBar label="Not found" />
        <FeedEmpty action={<BarLink href="/orgs">open the directory</BarLink>}>
          No organisation is filed under /orgs/{slug}.
        </FeedEmpty>
      </>
    );
  }

  return <OrgView org={org} />;
}
