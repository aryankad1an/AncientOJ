"use client";

import type { Org, OrgAccess } from "@/lib/content";
import { setMembership, type Membership } from "@/lib/orgs";
import { BarButton, ConfirmButton } from "./ui";

/** What the button says, per access rule, when you are not in yet. */
const JOIN_VERB: Record<OrgAccess, string> = {
  open: "join",
  request: "ask to join",
  invite: "invite only",
};

/**
 * Membership in one cell: in, waiting, or the way in. Leaving is asked at the
 * button, like every other thing that cannot simply be taken back — an
 * invite-only organisation cannot be rejoined without its code.
 */
export function JoinControl({ org, standing }: { org: Org; standing?: Membership }) {
  if (standing === "member") {
    return (
      <>
        <span className="mono stand" data-in>
          member
        </span>
        <ConfirmButton
          onConfirm={() => setMembership(org.slug, null)}
          question={`Leave ${org.name}?`}
          detail={
            org.access === "invite"
              ? "It is invite only: coming back takes its code."
              : "You can join again from the directory."
          }
          confirm="leave"
        >
          leave
        </ConfirmButton>
      </>
    );
  }

  if (standing === "pending") {
    return (
      <>
        <span className="mono stand">requested</span>
        <BarButton onClick={() => setMembership(org.slug, null)} title="withdraw the request">
          withdraw
        </BarButton>
      </>
    );
  }

  return (
    <>
      <span className="mono stand">{org.access}</span>
      {org.access === "invite" ? (
        <span className="mono dim">code needed</span>
      ) : (
        <BarButton onClick={() => setMembership(org.slug, org.access === "open" ? "member" : "pending")}>
          {JOIN_VERB[org.access]}
        </BarButton>
      )}
    </>
  );
}
