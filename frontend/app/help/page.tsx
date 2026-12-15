import { redirect } from "next/navigation";
import { HELP, helpHref } from "@/lib/help";

/** There is one help page for now, so the index is that page. */
export default function HelpIndex() {
  redirect(helpHref(HELP[0].id));
}
