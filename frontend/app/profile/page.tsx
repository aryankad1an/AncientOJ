import { queryPage, type Query } from "@/lib/nav";
import { ProfileView } from "@/components/ProfileView";
import { SignInFirst } from "@/components/SignInFirst";
import { Unreachable } from "@/components/Unreachable";
import { briefPage } from "@/lib/brief";
import { read, readWriting } from "@/lib/server";

export const metadata = { title: "Your profile — AncientOJ" };

export default async function ProfilePage({ searchParams }: { searchParams: Promise<Query> }) {
  const me = await read("me", {});
  if (me === null) return <SignInFirst next="/profile">Sign in to see your profile.</SignInFirst>;
  if (!me) return <Unreachable />;
  const query = await searchParams;
  if (query.tab !== "blog") return <ProfileView profile={me} page={queryPage(query)} />;
  const writing = await readWriting(me.username);
  return <ProfileView profile={me} writing={writing ? briefPage(writing) : null} />;
}
