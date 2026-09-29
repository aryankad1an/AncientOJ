import { redirect } from "next/navigation";

/** The setter became Labs. The old address still works, because links to it were handed out. */
export default function SetterPage() {
  redirect("/labs");
}
