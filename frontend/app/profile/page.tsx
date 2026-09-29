import { Fetching } from "@/components/ui";
import { PROFILE } from "@/lib/content";
import { ProfileView } from "@/components/ProfileView";

export const metadata = { title: `${PROFILE.username} — AncientOJ` };

export default function ProfilePage() {
  return (
    <Fetching label="Opening the account">
      <ProfileView />
    </Fetching>
  );
}
