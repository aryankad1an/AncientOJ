import { ChatsView } from "@/components/Inbox";
import { SignInFirst } from "@/components/SignInFirst";
import { Unreachable } from "@/components/Unreachable";
import { read } from "@/lib/server";

export const metadata = { title: "Messages — AncientOJ" };

export default async function MessagesPage() {
  const chats = await read("chats", {});
  if (chats === null) {
    return <SignInFirst next="/inbox/messages">Sign in to see your messages.</SignInFirst>;
  }
  return chats ? <ChatsView chats={chats} /> : <Unreachable />;
}
