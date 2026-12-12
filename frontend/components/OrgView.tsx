// TBD in other phases: Orgs. No page uses this yet; it is kept for when the section is built.
"use client";

import { JoinControl } from "./JoinControl";
import { ProblemRow } from "./ProblemRow";
import {
  Block,
  CodePane,
  DefList,
  FeedEmpty,
  PageBar,
  SectionBar,
  UserList,
} from "./ui";
import { problemsInOrg, type Org } from "@/lib/content";
import { useJoined } from "@/lib/orgs";

/** One organisation: who runs it, how you get in, and what it has published. */
export function OrgView({ org }: { org: Org }) {
  const member = useJoined().has(org.slug);
  const problems = problemsInOrg(org.slug);

  return (
    <article>
      <PageBar
        back={{ href: "/orgs", label: "organisations" }}
        end={<JoinControl org={org} member={member} />}
      >
        <span className="mono dim">{org.kind}</span>
      </PageBar>

      <header className="art-head">
        <span className="mono art-head__kicker">
          {org.region} · founded {org.founded}
        </span>
        <h1 className="pgtitle">{org.name}</h1>
        <div className="art-head__meta">
          <span className="mono stand" data-in={member || undefined}>
            {member ? "member" : `${org.access} to join`}
          </span>
          <span className="mono dim">
            {org.members.toLocaleString("en-GB")} members
          </span>
        </div>
      </header>

      <SectionBar label="About" />
      <Block>
        <p className="pcard__bio">{org.blurb}</p>
        <div className="phead__limits">
          <DefList
            termWidth={150}
            rows={[
              ["kind", org.kind],
              ["access", org.access],
              ["region", org.region],
              ["founded", org.founded],
              ["admins", <UserList key="admins" handles={org.admins} />],
              ["problems", String(problems.length)],
            ]}
          />
        </div>
      </Block>

      <SectionBar label="Invite code" meta={member ? undefined : "members only"} />
      <Block>
        {member ? (
          <CodePane label={`${org.name} invite`} text={org.code} />
        ) : (
          <p className="mono dim frm__hint">
            Join the organisation to see the code you can pass on.
          </p>
        )}
      </Block>

      <SectionBar label="Problems" meta={`${problems.length}`} />
      {problems.length > 0 ? (
        <div className="ptab">
          {problems.map((p) => (
            <ProblemRow key={p.code} problem={p} showTags={false} />
          ))}
        </div>
      ) : (
        <FeedEmpty>Nothing published under this organisation yet.</FeedEmpty>
      )}
    </article>
  );
}
