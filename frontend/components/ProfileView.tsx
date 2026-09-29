"use client";

import { useState } from "react";
import Link from "next/link";
import { EditProfile } from "./EditProfile";
import { PostRow } from "./PostRow";
import { ProblemRow } from "./ProblemRow";
import {
  BarButton,
  BarLink,
  Block,
  DefList,
  Feed,
  FeedEmpty,
  ProfileCard,
  SectionBar,
  Stats,
  TextLink,
  When,
} from "./ui";
import {
  fmt,
  orgHref,
  orgName,
  problemHref,
  problemsBy,
  submissions,
  type Profile,
} from "@/lib/content";
import { ACCOUNT, useProfile } from "@/lib/profile";
import { usePosts } from "@/lib/posts";

/** Your own account: the card with an edit button, then everything below it. */
export function ProfileView() {
  const [editing, setEditing] = useState(false);
  const p = useProfile();

  return (
    <>
      <Block>
        {editing ? (
          <EditProfile onDone={() => setEditing(false)} />
        ) : (
          <ProfileCard
            profile={p}
            action={<BarButton onClick={() => setEditing(true)}>edit profile</BarButton>}
          />
        )}
      </Block>
      {/* authorship follows the account, not the display handle — see lib/profile */}
      <ProfileSections profile={p} handle={ACCOUNT} />
    </>
  );
}

/** Somebody else's page: the same sections, and nothing to edit. */
export function PersonView({ profile }: { profile: Profile }) {
  return (
    <>
      <Block>
        <ProfileCard profile={profile} />
      </Block>
      <ProfileSections profile={profile} handle={profile.username} />
    </>
  );
}

/** What a profile shows below the card, for anyone: activity, memberships, writing, problems, submissions. */
function ProfileSections({ profile: p, handle }: { profile: Profile; handle: string }) {
  const entries = usePosts()
    .filter((e) => e.author === handle)
    .sort((a, b) => b.date.localeCompare(a.date));
  const problems = problemsBy(handle);
  const sent = submissions(p);
  const accepted = sent.filter((r) => r.verdict === "AC");
  const solved = new Set(accepted.map((r) => r.code)).size;
  const own = handle === ACCOUNT;

  return (
    <>
      <SectionBar
        label="Activity"
        meta={
          <>
            last visit <When iso={p.lastVisit} />
          </>
        }
      />
      <Block>
        <Stats
          items={[
            {
              label: "blog entries",
              value: entries.length,
              note: entries[0] ? (
                <>
                  latest <When iso={entries[0].date} />
                </>
              ) : undefined,
            },
            { label: "problems authored", value: problems.length },
            { label: "submissions", value: sent.length, note: "recent" },
            {
              label: "accepted",
              value: accepted.length,
              note: `${solved} distinct ${solved === 1 ? "problem" : "problems"}`,
            },
            { label: "organisations", value: p.orgs.length },
          ]}
        />
      </Block>

      <SectionBar label="Organisations" meta={`${p.orgs.length}`} />
      {p.orgs.length > 0 ? (
        <Block>
          <DefList
            rows={p.orgs.map((o) => [
              <TextLink key={o.org} href={orgHref(o.org)}>
                {orgName(o.org)}
              </TextLink>,
              `member since ${o.since}`,
            ])}
          />
        </Block>
      ) : (
        <FeedEmpty action={own && <BarLink href="/orgs">browse organisations</BarLink>}>
          {own ? "You have not joined an organisation." : `${handle} is not in an organisation.`}
        </FeedEmpty>
      )}

      <SectionBar
        label="Blog entries"
        meta={`${entries.length} ${entries.length === 1 ? "entry" : "entries"}`}
      />
      <Feed>
        {entries.map((entry) => (
          <PostRow key={entry.slug} post={entry} />
        ))}
        {entries.length === 0 && (
          <FeedEmpty action={own && <BarLink href="/blog/new">write an entry</BarLink>}>
            {own ? "Nothing written yet." : `${handle} has not written anything yet.`}
          </FeedEmpty>
        )}
      </Feed>

      <SectionBar label="Problems authored" meta={`${problems.length}`} />
      {problems.length > 0 ? (
        <div className="ptab">
          {problems.map((pr) => (
            <ProblemRow key={pr.code} problem={pr} showTags={false} />
          ))}
        </div>
      ) : (
        <FeedEmpty>{own ? "No problems published yet." : `No problems by ${handle} yet.`}</FeedEmpty>
      )}

      <SectionBar label="Submissions" meta={`${sent.length} recent`} />
      {sent.length > 0 ? (
        <Block>
          <DefList
            termWidth={130}
            rows={sent.map((r, i) => [
              fmt(r.date),
              <span key={`${r.date}-${r.code}-${i}`} className="subm">
                <span className={r.verdict === "AC" ? "acc" : "dim"}>{r.verdict}</span>
                <Link className="subm__what" href={problemHref(r.code)}>
                  {r.code.replace("AOJ-", "")} · {r.title}
                </Link>
                <span className="dim">{r.ms} ms</span>
              </span>,
            ])}
          />
        </Block>
      ) : (
        <FeedEmpty>No submissions yet.</FeedEmpty>
      )}
    </>
  );
}
