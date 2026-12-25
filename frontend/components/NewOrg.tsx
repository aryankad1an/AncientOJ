// TBD in other phases: Orgs. No page uses this yet; it is kept for when the section is built.
"use client";

import {
  ORG_ACCESS,
  ORG_KINDS,
  slugify,
  type OrgAccess,
  type OrgKind,
} from "@/lib/content";
import { codeFor, slugTaken } from "@/lib/orgs";
import { useDraft } from "@/lib/drafts";
import {
  BarButton,
  Block,
  FormFoot,
  FormGrid,
  FormRow,
  PageBar,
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

  const taken = slug !== "" && slugTaken(slug);
  return (
    <>
      <PageBar back={{ href: "/orgs", label: "organisations" }}>
        <span className="mono dim">new organisation</span>
        <span className="mono dim">{ready ? "draft saved" : "reading any saved draft…"}</span>
      </PageBar>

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
                : "filing one is in progress; the draft is kept"
          }
        >
          <BarButton onClick={reset} title="empty every field and the saved draft">
            clear
          </BarButton>
          <BarButton on disabled="filing is not ready yet; the draft is kept">
            file organisation
          </BarButton>
        </FormFoot>
      </Block>
    </>
  );
}
