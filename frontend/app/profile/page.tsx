import type { Query } from "@/lib/nav";
import { ProfileView } from "@/components/ProfileView";
import { SignInFirst } from "@/components/SignInFirst";
import { Unreachable } from "@/components/Unreachable";
import { briefPage } from "@/lib/brief";
import { readMe, readWriting } from "@/lib/server";

export const metadata = { title: "Your profile — AncientOJ" };

export default async function ProfilePage({ searchParams }: { searchParams: Promise<Query> }) {
  const me = await readMe();
  if (me === null) return <SignInFirst next="/profile">Sign in to see your profile.</SignInFirst>;
  if (!me) return <Unreachable />;
  const blog = (await searchParams).tab === "blog";
  if (!blog) return <ProfileView profile={me} />;
  const writing = await readWriting(me.username);
  return <ProfileView profile={me} writing={writing ? briefPage(writing) : null} />;
}
