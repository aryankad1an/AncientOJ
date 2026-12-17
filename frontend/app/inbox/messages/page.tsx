import { ChatsView } from "@/components/Inbox";
import { SignInFirst } from "@/components/SignInFirst";
import { Unreachable } from "@/components/Unreachable";
import { read, readMe } from "@/lib/server";

export const metadata = { title: "Messages — AncientOJ" };

export default async function MessagesPage() {
  const me = await readMe();
  if (me === null) {
    return <SignInFirst next="/inbox/messages">Sign in to see your messages.</SignInFirst>;
  }
  const chats = me && (await read("chats", {}));
  return chats ? <ChatsView chats={chats} /> : <Unreachable />;
}
