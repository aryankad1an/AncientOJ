"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ORG_ACCESS,
  ORG_KINDS,
  orgHref,
  slugify,
  type Org,
  type OrgAccess,
  type OrgKind,
} from "@/lib/content";
import { addOrg, codeFor, slugTaken, useOrgState } from "@/lib/orgs";
import { useDraft } from "@/lib/drafts";
import { useProfile } from "@/lib/profile";
import {
  BarButton,
  BarLink,
  Block,
  FormFoot,
  FormGrid,
  FormRow,
  SectionBar,
  SelectField,
  StaticField,
  TextArea,
  TextField,
} from "./ui";

const KEY = "aoj:org-draft";

type OrgDraft = { name: string; kind: OrgKind; access: OrgAccess; region: string; blurb: string };

const EMPTY: OrgDraft = {
  name: "",
  kind: "club",
  access: "request",
  region: "",
  blurb: "",
};

const ACCESS_HINT: Record<OrgAccess, string> = {
  open: "anyone joins without asking",
  request: "people ask, and an admin answers",
  invite: "only someone holding the code gets in",
};

/** Filing a new organisation. Slug and invite code are derived from the name; the draft survives a reload. */
export function NewOrg() {
  const { value: draft, patch, reset, ready } = useDraft<OrgDraft>(KEY, EMPTY);
  const { created } = useOrgState();
  const me = useProfile();
  const [filed, setFiled] = useState<Org | null>(null);

  const name = draft.name.trim();
  const slug = slugify(name);
  const code = codeFor(slug);

  /** What is still missing, phrased as the thing left to type. */
  const missing =
    name === ""
      ? "a name"
      : slug === ""
        ? "a name with at least one letter or digit"
        : draft.blurb.trim() === ""
          ? "a line saying what it is for"
          : null;

  const taken = slug !== "" && slugTaken(slug, created);
  const blocked = Boolean(missing) || taken;

  const file = () => {
    if (blocked) return;
    const org: Org = {
      slug,
      name,
      kind: draft.kind,
      access: draft.access,
      blurb: draft.blurb.trim(),
      region: draft.region.trim() || "unstated",
      founded: String(new Date().getFullYear()),
      members: 1,
      admins: [me.username],
      code,
    };
    addOrg(org);
    reset();
    setFiled(org);
  };

  if (filed) {
    return (
      <div className="done">
        <span className="mono dim">Filed · you are its first admin</span>
        <h1 className="pgtitle">{filed.name}</h1>
        <p className="pcard__bio">
          Listed in the directory. The code below is the way in.
        </p>
        <p className="mono org__code">{filed.code}</p>
        <div className="done__acts">
          <BarLink href={orgHref(filed.slug)} on>
            open {filed.slug}
          </BarLink>
          <BarLink href="/orgs">back to the directory</BarLink>
          <BarButton onClick={() => setFiled(null)}>file another</BarButton>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="subbar">
        <div className="bar">
          <Link className="mono dim backlink" href="/orgs">
            ← organisations
          </Link>
          <span className="mono dim">new organisation</span>
          <span className="mono dim">
            {ready ? "draft saved" : "reading any saved draft…"}
          </span>
        </div>
      </div>

      <SectionBar label="Identity" meta={slug ? `/orgs/${slug}` : "unnamed"} />
      <Block>
        <FormGrid>
          <FormRow
            label="Name"
            hint={
              taken ? (
                <span className="frm__err">
                  An organisation already uses /orgs/{slug}. Pick another name.
                </span>
              ) : (
                `the address becomes /orgs/${slug || "…"}`
              )
            }
          >
            <TextField
              value={draft.name}
              onChange={(v) => patch({ name: v })}
              placeholder="Sundial School"
              maxLength={60}
            />
          </FormRow>

          <FormRow label="What it is for" hint="one line, shown in the directory">
            <TextArea
              rows={2}
              value={draft.blurb}
              onChange={(v) => patch({ blurb: v })}
              placeholder="Teaching set for a first algorithms course."
              maxLength={200}
            />
          </FormRow>
        </FormGrid>
      </Block>

      <SectionBar label="Membership" meta={code} />
      <Block>
        <FormGrid cols>
          <FormRow label="Kind" as="group" hint="how the directory files it">
            <SelectField
              value={draft.kind}
              options={ORG_KINDS}
              allowNone={false}
              onChange={(v) => patch({ kind: v as OrgKind })}
            />
          </FormRow>

          <FormRow label="Access" as="group" hint={ACCESS_HINT[draft.access]}>
            <SelectField
              value={draft.access}
              options={ORG_ACCESS}
              allowNone={false}
              onChange={(v) => patch({ access: v as OrgAccess })}
            />
          </FormRow>

          <FormRow label="Region" hint="a city, or leave it for distributed">
            <TextField
              value={draft.region}
              onChange={(v) => patch({ region: v })}
              placeholder="Pune, IN"
              maxLength={40}
            />
          </FormRow>

          <FormRow label="Invite code" hint="derived from the name; hand it out yourself">
            <StaticField value={code} copy />
          </FormRow>
        </FormGrid>
      </Block>

      <Block>
        <FormFoot
          note={
            taken
              ? "that address is taken"
              : missing
                ? `still needs ${missing}`
                : `ready · you become the first admin of ${name}`
          }
        >
          <BarButton onClick={reset} title="empty every field and the saved draft">
            clear
          </BarButton>
          <BarButton on onClick={file} disabled={blocked}>
            file organisation
          </BarButton>
        </FormFoot>
      </Block>
    </>
  );
}
