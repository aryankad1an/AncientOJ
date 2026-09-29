"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ORG_ACCESS,
  ORG_KINDS,
  orgByCode,
  orgHref,
  problemsInOrg,
  type Org,
  type OrgAccess,
} from "@/lib/content";
import { setMembership, useOrgState, useOrgs, type Membership } from "@/lib/orgs";
import { useUrlState } from "@/lib/urlstate";
import {
  BarButton,
  BarLink,
  Feed,
  FeedEmpty,
  FeedRow,
  Field,
  FilterBar,
  Popover,
  SectionBar,
  Segmented,
  SelectField,
  TextField,
  ToggleChip,
} from "./ui";

const SORTS = ["largest", "a→z", "newest"] as const;

/** What the button says, per access rule, when you are not in yet. */
const JOIN_VERB: Record<OrgAccess, string> = {
  open: "join",
  request: "ask to join",
  invite: "invite only",
};

/** The organisation directory. Every row states how you get in and offers the control for it. */
export function OrgDirectory() {
  const { get, set } = useUrlState();
  const orgs = useOrgs();
  const { joined } = useOrgState();

  const kind = get("kind");
  const access = get("access");
  const mine = get("mine") === "on";
  const sort = (SORTS as readonly string[]).includes(get("sort"))
    ? (get("sort") as (typeof SORTS)[number])
    : "largest";

  const reset = () => set({ kind: null, access: null, mine: null, sort: null });

  const rows = useMemo(() => {
    const out = orgs.filter(
      (o) =>
        (kind === "" || o.kind === kind) &&
        (access === "" || o.access === access) &&
        (!mine || Boolean(joined[o.slug])),
    );
    return out.sort((a, b) => {
      if (sort === "a→z") return a.name.localeCompare(b.name);
      if (sort === "newest") return b.founded.localeCompare(a.founded);
      return b.members - a.members;
    });
  }, [orgs, joined, kind, access, mine, sort]);

  const memberCount = orgs.filter((o) => joined[o.slug] === "member").length;

  return (
    <>
      <div className="subbar">
        <FilterBar
          onReset={reset}
          fold
          active={[kind, access].filter(Boolean).length + (mine ? 1 : 0)}
          end={
            <>
              <JoinByCode />
              <BarLink href="/orgs/new">new organisation</BarLink>
            </>
          }
        >
          <Field label="Kind">
            <SelectField
              value={kind}
              options={ORG_KINDS}
              onChange={(v) => set({ kind: v })}
              noneLabel="any"
            />
          </Field>
          <Field label="Access">
            <SelectField
              value={access}
              options={ORG_ACCESS}
              onChange={(v) => set({ access: v })}
              noneLabel="any"
            />
          </Field>
          <Field label="Sort">
            <Segmented
              options={SORTS}
              value={sort}
              onChange={(v) => set({ sort: v === "largest" ? null : v })}
            />
          </Field>
          <ToggleChip on={mine} onChange={(v) => set({ mine: v ? "on" : null })}>
            mine only
          </ToggleChip>
        </FilterBar>
      </div>

      <SectionBar
        label="Organisations"
        meta={`${rows.length} of ${orgs.length} · in ${memberCount}`}
      />

      <Feed>
        {rows.map((o) => (
          <OrgRow key={o.slug} org={o} standing={joined[o.slug]} />
        ))}

        {rows.length === 0 && (
          <FeedEmpty
            action={
              mine ? (
                <BarButton onClick={() => set({ mine: null })}>show every org</BarButton>
              ) : (
                <BarButton onClick={reset}>clear filters</BarButton>
              )
            }
          >
            {mine
              ? "You have not joined an organisation yet."
              : "No organisation matches those filters."}
          </FeedEmpty>
        )}
      </Feed>
    </>
  );
}

/** One directory line: who they are, and the single control that changes that. */
function OrgRow({ org, standing }: { org: Org; standing?: Membership }) {
  const problems = problemsInOrg(org.slug).length;

  return (
    <FeedRow
      className="row--wide"
      lead={org.members.toLocaleString("en-GB")}
      title={
        <Link className="row__link" href={orgHref(org.slug)}>
          {org.name}
        </Link>
      }
      body={org.blurb}
      sub={
        <>
          {org.kind} · {org.region} · since {org.founded} ·{" "}
          {problems === 1 ? "1 problem" : `${problems} problems`}
        </>
      }
      right={
        <span className="row__end">
          <JoinControl org={org} standing={standing} />
        </span>
      }
    />
  );
}

/** Membership in one cell: in, waiting, or the way in. Leaving asks first — an invite-only org cannot be rejoined. */
export function JoinControl({ org, standing }: { org: Org; standing?: Membership }) {
  const [confirming, setConfirming] = useState(false);

  if (standing === "member") {
    return confirming ? (
      <>
        <span className="mono dim">leave {org.name}?</span>
        <span className="org__act">
          <BarButton onClick={() => setConfirming(false)}>keep</BarButton>
          <BarButton
            on
            onClick={() => {
              setMembership(org.slug, null);
              setConfirming(false);
            }}
          >
            leave
          </BarButton>
        </span>
      </>
    ) : (
      <>
        <span className="mono stand" data-in>
          member
        </span>
        <BarButton onClick={() => setConfirming(true)}>leave</BarButton>
      </>
    );
  }

  if (standing === "pending") {
    return (
      <>
        <span className="mono stand">requested</span>
        <BarButton
          onClick={() => setMembership(org.slug, null)}
          title="withdraw the request"
        >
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
        <BarButton
          onClick={() =>
            setMembership(org.slug, org.access === "open" ? "member" : "pending")
          }
        >
          {JOIN_VERB[org.access]}
        </BarButton>
      )}
    </>
  );
}

/** The other way in: a code someone pasted to you. */
function JoinByCode() {
  const [code, setCode] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const { joined } = useOrgState();

  const submit = () => {
    const org = orgByCode(code);
    if (!org) {
      setResult("No organisation has that code. Check it with whoever sent it.");
      return;
    }
    if (joined[org.slug] === "member") {
      setResult(`You are already a member of ${org.name}.`);
      return;
    }
    setMembership(org.slug, "member");
    setResult(`Joined ${org.name}.`);
    setCode("");
  };

  return (
    <Popover
      width={380}
      align="end"
      trigger={({ open, toggle }) => (
        <BarButton
          expanded={open}
          onClick={() => {
            setResult(null);
            toggle();
          }}
        >
          join by code ▾
        </BarButton>
      )}
    >
      {() => (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label className="frm__row">
            <span className="mono dim">Invite code</span>
            <TextField
              value={code}
              onChange={(v) => {
                setCode(v);
                setResult(null);
              }}
              variant="mono"
              placeholder="CORE-2026"
              autoFocus
            />
          </label>

          <div className="pop__foot">
            <span className="mono dim frm__hint">
              {result ?? "Codes are handed out by an organisation's admins."}
            </span>
            <BarButton on onClick={submit} disabled={code.trim() === ""}>
              join
            </BarButton>
          </div>
        </form>
      )}
    </Popover>
  );
}
