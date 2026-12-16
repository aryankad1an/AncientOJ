import { queryPage, type Query } from "@/lib/nav";
import { notFound, redirect } from "next/navigation";
import { PersonView } from "@/components/ProfileView";
import { Unreachable } from "@/components/Unreachable";
import type { Profile } from "@/lib/content";
import { briefPage } from "@/lib/brief";
import { read, readMe, readWriting } from "@/lib/server";

type Params = { params: Promise<{ handle: string }> };

const handleOf = async ({ params }: Params) => decodeURIComponent((await params).handle);

export async function generateMetadata(props: Params) {
  return { title: `${await handleOf(props)} — AncientOJ` };
}

/** Anyone's profile, by handle. Your own lives at `/profile`, where it can be edited. */
export default async function PersonPage(props: Params & { searchParams: Promise<Query> }) {
  const handle = await handleOf(props);
  const [me, profile] = await Promise.all([
    readMe(),
    read<Profile>(`/profiles/${encodeURIComponent(handle)}`),
  ]);
  if (profile === null) notFound();
  if (!profile) return <Unreachable />;
  const query = await props.searchParams;
  const blog = query.tab === "blog";
  if (profile.username === me?.username) {
    redirect(blog ? "/profile?tab=blog" : queryPage(query) > 1 ? `/profile?page=${queryPage(query)}` : "/profile");
  }
  if (!blog) return <PersonView profile={profile} page={queryPage(query)} />;
  const writing = await readWriting(profile.username);
  return <PersonView profile={profile} writing={writing ? briefPage(writing) : null} />;
}
