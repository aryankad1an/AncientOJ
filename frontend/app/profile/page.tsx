import { ProfileView } from "@/components/ProfileView";
import { SignInFirst } from "@/components/SignInFirst";
import { Unreachable } from "@/components/Unreachable";
import { briefPage } from "@/lib/brief";
import { readMe, readWriting } from "@/lib/server";

export const metadata = { title: "Your profile — AncientOJ" };

export default async function ProfilePage() {
  const me = await readMe();
  if (me === null) return <SignInFirst next="/profile">Sign in to see your profile.</SignInFirst>;
  const writing = me && (await readWriting(me.username));
  if (!me || !writing) return <Unreachable />;
  return <ProfileView profile={me} writing={briefPage(writing)} />;
}
