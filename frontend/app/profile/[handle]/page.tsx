import { notFound, redirect } from "next/navigation";
import { PersonView } from "@/components/ProfileView";
import { Unreachable } from "@/components/Unreachable";
import { handleOf, type HandleParams, type Query } from "@/lib/nav";
import { ownTab, profileTab } from "@/lib/profiletab";
import { read } from "@/lib/server";

export async function generateMetadata(props: HandleParams) {
  return { title: `${await handleOf(props)} — AncientOJ` };
}

/** Anyone's profile, by handle. Your own lives at `/profile`, where it can be edited. */
export default async function PersonPage(props: HandleParams & { searchParams: Promise<Query> }) {
  const handle = await handleOf(props);
  const profile = await read("profile", { handle });
  if (profile === null) notFound();
  if (!profile) return <Unreachable />;
  const query = await props.searchParams;
  if (profile.isSelf) redirect(ownTab(query));
  return <PersonView profile={profile} {...await profileTab(query, profile.username)} />;
}
