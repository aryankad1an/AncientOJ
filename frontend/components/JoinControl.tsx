// TBD in other phases: Orgs. No page uses this yet; it is kept for when the section is built.
"use client";

import type { Org, OrgAccess } from "@/lib/content";
import { BarButton } from "./ui";

/** What the button will say, per access rule, when you are not in yet. */
const JOIN_VERB: Record<OrgAccess, string> = {
  open: "join",
  request: "ask to join",
  invite: "invite only",
};

/** Membership in one cell: in, or the way in, which is still to be built. */
export function JoinControl({ org, member }: { org: Org; member: boolean }) {
  if (member) {
    return (
      <span className="mono stand" data-in>
        member
      </span>
    );
  }

  return (
    <>
      <span className="mono stand">{org.access}</span>
      {org.access === "invite" ? (
        <span className="mono dim">code needed</span>
      ) : (
        <BarButton disabled="joining is not ready yet">
          {JOIN_VERB[org.access]}
        </BarButton>
      )}
    </>
  );
}
