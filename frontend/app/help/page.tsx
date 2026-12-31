import { redirect } from "next/navigation";
import { HELP, helpHref } from "@/lib/help";

/** The help pages are read one at a time, so their index is the first of them. */
export default function HelpIndex() {
  redirect(helpHref(HELP[0].id));
}
