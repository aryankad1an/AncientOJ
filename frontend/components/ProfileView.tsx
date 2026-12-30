"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { History } from "./JudgeResults";
import { useProfileHistory } from "@/lib/submissions";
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
  Field,
  FilterBar,
  Segmented,
  Pagination,
  ProfileCard,
  Spot,
} from "./ui";
import { api } from "@/lib/api";
import type { Post, PostHead, PostPage, Profile } from "@/lib/content";
import { setMe, useMe, useSend } from "@/lib/session";

type Props = {
  profile: Profile;
  /** their latest entries */
  writing?: PostPage<Post | PostHead> | null;
  /** the page of their submissions the address asks for, from 1 */
  page?: number;
};

/** Your own account: the card with an edit button, then everything below it. */
export function ProfileView({ profile, writing, page }: Props) {
  /** what the card has given way to, if anything */
  const [editing, setEditing] = useState<"profile" | "password" | null>(null);
  const done = () => setEditing(null);
  const router = useRouter();
  const { busy, error, send, leave } = useSend();

  const signOut = () =>
    send(async () => {
      await api.signOut();
      setMe(null);
      leave(() => {
        router.push("/");
        router.refresh();
      });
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
                <Spot name="edit-profile"><BarButton onClick={() => setEditing("profile")}>edit profile</BarButton></Spot>
                <Spot name="password"><BarButton onClick={() => setEditing("password")}>change password</BarButton></Spot>
                <BarButton onClick={signOut} busy={busy} disabled={busy && "signing you out"}>
                  sign out
                </BarButton>
              </>
            }
          />
        )}
      </Block>
      <ProfileSections profile={profile} writing={writing} page={page} own />
    </>
  );
}

/** Somebody else's page: the same sections, and nothing to edit. */
export function PersonView({ profile, writing, page }: Props) {
  const me = useMe();
  return (
    <>
      <Block>
        <ProfileCard
          profile={profile}
          action={
            me &&
            me.username !== profile.username && (
              <Spot name="message"><BarLink href={chatHref(profile.username)}>message</BarLink></Spot>
            )
          }
        />
      </Block>
      <ProfileSections profile={profile} writing={writing} page={page} />
    </>
  );
}

/** What a profile shows below the card, for anyone. */
function ProfileSections({ profile: p, writing, page = 1, own = false }: Props & { own?: boolean }) {
  const handle = p.username;
  const path = own ? "/profile" : profileHref(handle);
  const router = useRouter();
  const [asking, ask] = useTransition();
  return (
    <>
      <FilterBar
        end={writing && writing.total > 0 && (
          <>
            <span className="mono dim">{writing.total} {writing.total === 1 ? "entry" : "entries"}</span>
            {writing.total > writing.items.length && (
              <BarLink href={`/blog?author=${encodeURIComponent(handle)}`}>all of them</BarLink>
            )}
          </>
        )}
      >
        <Field label="Show">
          <Segmented options={["submissions", "blog"] as const}
            value={writing === undefined ? "submissions" : "blog"}
            label={v => v === "blog" ? "blog entries" : "submissions"}
            href={v => v === "blog" ? path + "?tab=blog" : path} />
        </Field>
      </FilterBar>
      <div className="profile-section">
        {writing === undefined ? <ProfileHistory handle={handle} own={own} page={page} path={path} /> :
          writing ? <Writing handle={handle} own={own} writing={writing} /> :
            <FeedEmpty action={<BarButton onClick={() => ask(router.refresh)} busy={asking}>Try again</BarButton>}>
              Couldn’t load blog entries.
            </FeedEmpty>}
      </div>
    </>
  );
}

/** A page of their submissions at a time, the page in the address. */
function ProfileHistory({ handle, own, page, path }: { handle: string; own: boolean; page: number; path: string }) {
  const query = useProfileHistory(handle, page);
  const router = useRouter();
  const data = query.data;
  return (
    <History profile={own ? "own" : "other"}
      list={{ items: data?.items ?? [], pending: query.isPending, failed: query.isError,
        retry: () => query.refetch() }}
      footer={data && (
        <Pagination page={data.page} pages={data.pages}
          onPage={p => router.push(p === 1 ? path : `${path}?page=${p}`, { scroll: false })} />
      )} />
  );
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
