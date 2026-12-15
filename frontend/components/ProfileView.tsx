"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { History } from "./JudgeResults";
import { useHistory } from "@/lib/submissions";
import { profileHref } from "@/lib/content";
import { ChangePassword } from "./ChangePassword";
import { EditProfile } from "./EditProfile";
import { chatHref } from "./Inbox";
import { PostRow } from "./PostRow";
import {
  BarButton,
  BarLink,
  Block,
  Feed,
  FeedEmpty,
  Segmented,
  ProfileCard,
} from "./ui";
import { api } from "@/lib/api";
import type { Post, PostHead, PostPage, Profile } from "@/lib/content";
import { setMe, useMe, useSend } from "@/lib/session";

type Props = {
  profile: Profile;
  /** their latest entries */
  writing?: PostPage<Post | PostHead> | null;
};

/** Your own account: the card with an edit button, then everything below it. */
export function ProfileView({ profile, writing }: Props) {
  /** what the card has given way to, if anything */
  const [editing, setEditing] = useState<"profile" | "password" | null>(null);
  const done = () => setEditing(null);
  const router = useRouter();
  const { busy, error, send } = useSend();

  const signOut = () =>
    send(async () => {
      await api.signOut();
      setMe(null);
      router.push("/");
      router.refresh();
    });

  return (
    <>
      <Block>
        {editing === "profile" ? (
          <EditProfile profile={profile} onDone={done} />
        ) : editing === "password" ? (
          <ChangePassword profile={profile} onDone={done} />
        ) : (
          <ProfileCard
            profile={profile}
            action={
              <>
                {error && <span className="mono dim plain">{error}</span>}
                <BarButton onClick={() => setEditing("profile")}>edit profile</BarButton>
                <BarButton onClick={() => setEditing("password")}>change password</BarButton>
                <BarButton onClick={signOut} disabled={busy}>
                  sign out
                </BarButton>
              </>
            }
          />
        )}
      </Block>
      <ProfileSections profile={profile} writing={writing} own />
    </>
  );
}

/** Somebody else's page: the same sections, and nothing to edit. */
export function PersonView({ profile, writing }: Props) {
  const me = useMe();
  return (
    <>
      <Block>
        <ProfileCard
          profile={profile}
          action={
            me &&
            me.username !== profile.username && (
              <BarLink href={chatHref(profile.username)}>message</BarLink>
            )
          }
        />
      </Block>
      <ProfileSections profile={profile} writing={writing} />
    </>
  );
}

/** What a profile shows below the card, for anyone. */
function ProfileSections({ profile: p, writing, own = false }: Props & { own?: boolean }) {
  const handle = p.username;
  const path = own ? "/profile" : profileHref(handle);
  const router = useRouter();
  return (
    <>
      <nav className="profile-tabs activity-tabs" aria-label="Profile activity">
        <Segmented options={["submissions", "blog"] as const}
          value={writing === undefined ? "submissions" : "blog"}
          label={v => v === "blog" ? "Blog entries" : "Submissions"}
          href={v => v === "blog" ? path + "?tab=blog" : path} />
        {writing && writing.total > 0 && (
          <span className="profile-tabs__meta">
            <span className="mono dim">{writing.total} {writing.total === 1 ? "entry" : "entries"}</span>
            {writing.total > writing.items.length && (
              <BarLink href={`/blog?author=${encodeURIComponent(handle)}`}>all of them</BarLink>
            )}
          </span>
        )}
      </nav>
      {writing === undefined ? <ProfileHistory handle={handle} own={own} /> :
        writing ? <Writing handle={handle} own={own} writing={writing} /> :
          <FeedEmpty action={<BarButton onClick={() => router.refresh()}>Try again</BarButton>}>
            Couldn’t load blog entries.
          </FeedEmpty>}
    </>
  );
}

function ProfileHistory({ handle, own }: { handle: string; own: boolean }) {
  const history = useHistory(handle);
  return <History history={history} profile={own ? "own" : "other"} />;
}

function Writing({ handle, own, writing }: {
  handle: string;
  own: boolean;
  writing: NonNullable<Props["writing"]>;
}) {
  const entries = writing.items;

  return (
    <Feed>
      {entries.map((entry) => (
        <PostRow key={entry.code} post={entry} />
      ))}
      {entries.length === 0 && (
        <FeedEmpty action={own && <BarLink href="/blog/new">write an entry</BarLink>}>
          {own ? "Nothing written yet." : `${handle} has not written anything yet.`}
        </FeedEmpty>
      )}
    </Feed>
  );
}
