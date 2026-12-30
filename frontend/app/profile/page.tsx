import type { Query } from "@/lib/nav";
import { ProfileView } from "@/components/ProfileView";
import { SignInFirst } from "@/components/SignInFirst";
import { Unreachable } from "@/components/Unreachable";
import { profileTab } from "@/lib/profiletab";
import { read } from "@/lib/server";

export const metadata = { title: "Your profile — AncientOJ" };

export default async function ProfilePage({ searchParams }: { searchParams: Promise<Query> }) {
  const me = await read("me", {});
  if (me === null) return <SignInFirst next="/profile">Sign in to see your profile.</SignInFirst>;
  if (!me) return <Unreachable />;
  return <ProfileView profile={me} {...await profileTab(await searchParams, me.username)} />;
}
