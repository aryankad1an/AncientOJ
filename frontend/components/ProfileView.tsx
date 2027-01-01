"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { History } from "./JudgeResults";
import { BanMenu } from "./BanMenu";
import { ChangeEmail } from "./ChangeEmail";
import { ChangePassword } from "./ChangePassword";
import { EditProfile } from "./EditProfile";
import { PostRow } from "./PostRow";
import { ProblemList } from "./ProblemTable";
import {
  BarButton,
  BarLink,
  Block,
  Feed,
  FeedEmpty,
  FeedFailed,
  Field,
  FilterBar,
  Segmented,
  Pagination,
  ProfileCard,
  Spot,
} from "./ui";
import { api } from "@/lib/api";
import { chatHref, profileHref, type Post, type PostHead, type PostPage, type Problem, type Profile } from "@/lib/content";
import { counted } from "@/lib/counted";
import { signedOut, useMe, useSend } from "@/lib/session";
import { useProfileHistory } from "@/lib/submissions";

type Props = {
  profile: Profile;
  /** their latest entries */
  writing?: PostPage<Post | PostHead> | null;
  /** the problems they set, alone or with others: of those that wait, the ones the reader may see */
  authored?: { items: Problem[]; page: number; pages: number; total: number } | null;
  /** the page of their submissions the address asks for, from 1 */
  page?: number;
};

/** Your own account: the card with an edit button, then everything below it. */
export function ProfileView({ profile, startEditing, ...section }: Props & { startEditing?: boolean }) {
  /** what the card has given way to, if anything */
  const [editing, setEditing] = useState<"profile" | "email" | "password" | null>(startEditing ? "profile" : null);
  const router = useRouter();
  const done = () => {
    setEditing(null);
    if (startEditing) router.replace("/profile", { scroll: false });
  };
  const { busy, error, send, leave } = useSend();

  const signOut = () =>
    send(async () => {
      await api.signOut();
      signedOut();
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
        ) : editing === "email" ? (
          <ChangeEmail profile={profile} onDone={done} />
        ) : editing === "password" ? (
          <ChangePassword profile={profile} onDone={done} />
        ) : (
          <ProfileCard
            profile={profile}
            action={
              <>
                {error && <span className="mono dim plain">{error}</span>}
                <Spot name="edit-profile"><BarButton onClick={() => setEditing("profile")}>edit profile</BarButton></Spot>
                {/* the tip is for whoever has none */}
                <Spot name={!profile.email && "email"}>
                  <BarButton onClick={() => setEditing("email")}>
                    {profile.email ? "change email" : profile.newEmail ? "confirm email" : "add an email"}
                  </BarButton>
                </Spot>
                <Spot name="password"><BarButton onClick={() => setEditing("password")}>change password</BarButton></Spot>
                <BarButton onClick={signOut} busy={busy} disabled={busy && "signing you out"}>
                  sign out
                </BarButton>
              </>
            }
          />
        )}
      </Block>
      <ProfileSections profile={profile} {...section} own />
    </>
  );
}

/** Somebody else's page: the same sections, and nothing to edit. */
export function PersonView({ profile, ...section }: Props) {
  const me = useMe();
  return (
    <>
      <Block>
        <ProfileCard
          profile={profile}
          action={
            me &&
            me.username !== profile.username && (
              <>
                <BanMenu profile={profile} />
                <Spot name="message"><BarLink href={chatHref(profile.username)}>message</BarLink></Spot>
              </>
            )
          }
        />
      </Block>
      <ProfileSections profile={profile} {...section} />
    </>
  );
}

const SECTIONS = ["submissions", "problems", "blog"] as const;

/** What a profile shows below the card, for anyone. */
function ProfileSections({ profile: p, writing, authored, page = 1, own = false }: Props & { own?: boolean }) {
  const handle = p.username;
  const path = own ? "/profile" : profileHref(handle);
  const router = useRouter();
  const [asking, ask] = useTransition();
  const failed = (what: string) => (
    <FeedFailed retry="Try again" onRetry={() => ask(router.refresh)} busy={asking}>
      Couldn’t load {what}.
    </FeedFailed>
  );
  return (
    <>
      <FilterBar
        end={authored?.total ? (
          <span className="mono dim">{counted(authored.total, "problem")}</span>
        ) : writing && writing.total > 0 && (
          <>
            <span className="mono dim">{counted(writing.total, "entry", "entries")}</span>
            {writing.total > writing.items.length && (
              <BarLink href={`/blog?author=${encodeURIComponent(handle)}`}>all of them</BarLink>
            )}
          </>
        )}
      >
        <Field label="Show">
          <Segmented options={SECTIONS}
            spots={{ problems: "profile-problems" }}
            value={authored !== undefined ? "problems" : writing !== undefined ? "blog" : "submissions"}
            label={v => v === "blog" ? "blog entries" : v}
            href={v => v === "submissions" ? path : `${path}?tab=${v}`} />
        </Field>
      </FilterBar>
      <div className="profile-section">
        {authored !== undefined ? (
          authored ? <Authored handle={handle} own={own} problems={authored} /> : failed("problems")
        ) : writing !== undefined ? (
          writing ? <Writing handle={handle} own={own} writing={writing} /> : failed("blog entries")
        ) : (
          <ProfileHistory handle={handle} own={own} page={page} path={path} />
        )}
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

/** The problems they set, as the problemset lists them; one that waits for approval says so. */
function Authored({ handle, own, problems }: { handle: string; own: boolean; problems: NonNullable<Props["authored"]> }) {
  const router = useRouter();
  const path = own ? "/profile" : profileHref(handle);
  if (problems.items.length > 0) return <>
    <ProblemList problems={problems.items} />
    <Pagination page={problems.page} pages={problems.pages}
      onPage={p => router.push(`${path}?tab=problems&page=${p}`, { scroll: false })} />
  </>;
  return (
    <FeedEmpty action={own && <BarLink href="/labs">write a problem</BarLink>}>
      {own ? "No problems published yet." : `${handle} has not published any problems yet.`}
    </FeedEmpty>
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
