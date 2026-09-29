"use client";

import { OrgView } from "./OrgView";
import { BarLink, FeedEmpty, PageBar, SectionBar } from "./ui";
import { useOrgs } from "@/lib/orgs";

/** Resolves a slug against the shipped directory and the orgs filed here. */
export function OrgPage({ slug }: { slug: string }) {
  const org = useOrgs().find((o) => o.slug === slug);

  if (!org) {
    return (
      <>
        <PageBar back={{ href: "/orgs", label: "organisations" }}>
          <span className="mono dim">{slug}</span>
        </PageBar>
        <SectionBar label="Not found" />
        <FeedEmpty action={<BarLink href="/orgs">open the directory</BarLink>}>
          No organisation is filed under /orgs/{slug}.
        </FeedEmpty>
      </>
    );
  }

  return <OrgView org={org} />;
}
