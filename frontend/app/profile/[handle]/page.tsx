import { notFound, redirect } from "next/navigation";
import { Fetching } from "@/components/ui";
import { PersonView } from "@/components/ProfileView";
import { PEOPLE, PROFILE, profileOf } from "@/lib/content";

type Params = { params: Promise<{ handle: string }> };

/** Only handles in the register exist; anything else is a real 404, not a 200 that says so. */
export const dynamicParams = false;

export function generateStaticParams() {
  return PEOPLE.map((p) => ({ handle: p.handle }));
}

export async function generateMetadata({ params }: Params) {
  const handle = decodeURIComponent((await params).handle);
  return { title: profileOf(handle) ? `${handle} — AncientOJ` : "Not found — AncientOJ" };
}

/** Anyone's profile, by handle. Your own lives at `/profile`, where it can be edited. */
export default async function PersonPage({ params }: Params) {
  const handle = decodeURIComponent((await params).handle);
  if (handle === PROFILE.username) redirect("/profile");
  const profile = profileOf(handle);
  if (!profile) notFound();

  return (
    <Fetching label={`Opening ${handle}`}>
      <PersonView profile={profile} />
    </Fetching>
  );
}
