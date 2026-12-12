"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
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
  ProfileCard,
  SectionBar,
} from "./ui";
import { api } from "@/lib/api";
import type { Post, PostHead, PostPage, Profile } from "@/lib/content";
import { setMe, useMe, useSend } from "@/lib/session";

type Props = {
  profile: Profile;
  /** their latest entries */
  writing: PostPage<Post | PostHead>;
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
  const entries = writing.items;

  return (
    <>
      <SectionBar
        label="Blog entries"
        meta={`${writing.total} ${writing.total === 1 ? "entry" : "entries"}`}
        actions={
          writing.total > entries.length && (
            <BarLink href={`/blog?author=${encodeURIComponent(handle)}`}>all of them</BarLink>
          )
        }
      />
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
    </>
  );
}
