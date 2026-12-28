import { StatusView } from "@/components/StatusView";
import { read } from "@/lib/server";

export const metadata = { title: "Status — AncientOJ" };

/** Whether what the site runs on answers. */
export default async function StatusPage() {
  return <StatusView first={await read("status", {}) ?? null} />;
}
