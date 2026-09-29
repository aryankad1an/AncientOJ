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
} from "@/lib/content";
import { setMembership, useOrgState, useOrgs, type Membership } from "@/lib/orgs";
import { useUrlState } from "@/lib/urlstate";
import { JoinControl } from "./JoinControl";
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
  SubBar,
  TextField,
  ToggleChip,
} from "./ui";

const SORTS = ["largest", "a→z", "newest"] as const;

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
      <SubBar>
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
      </SubBar>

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
